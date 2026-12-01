package com.fitness.review.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fitness.assistant.service.VideoMessageService;
import com.fitness.content.entity.Exercise;
import com.fitness.content.entity.FormCheck;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.content.repository.FormCheckRepository;
import com.fitness.review.dto.ReviewResponse;
import com.fitness.review.entity.ReviewResult;
import com.fitness.review.entity.VideoClip;
import com.fitness.review.entity.VideoReviewRequest;
import com.fitness.review.repository.ReviewResultRepository;
import com.fitness.review.repository.VideoClipRepository;
import com.fitness.review.repository.VideoReviewRequestRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * Khối C: backend chỉ nhận clip và tạo dòng PENDING; analyzer (process riêng) poll bảng, chấm, ghi
 * review_results rồi xoá clip. Không hàm nào TRẢ VỀ clip — kể cả cho admin (§7).
 */
@Service
public class ReviewService {

	private static final Logger log = LoggerFactory.getLogger(ReviewService.class);
	private static final int MAX_CLIPS = 3;
	private static final int MAX_NOTE_CHARS = 2000;
	// Nặng trước nhẹ sau: người dùng đọc lỗi trước, mục đạt cuối cùng.
	private static final List<String> SEVERITY = List.of("FAIL", "WARN", "LOW_CONFIDENCE", "NOT_APPLICABLE", "PASS");
	private static final Comparator<ReviewResponse.CheckResultResponse> CHECK_ORDER = Comparator
			.comparing(ReviewResponse.CheckResultResponse::isPrimary).reversed()
			.thenComparingInt(c -> SEVERITY.indexOf(c.verdict()))
			.thenComparing(c -> String.valueOf(c.name() != null ? c.name() : c.code()));

	private final VideoReviewRequestRepository requests;
	private final VideoClipRepository clips;
	private final ReviewResultRepository results;
	private final ExerciseRepository exercises;
	private final FormCheckRepository formChecks;
	private final ClipStorage clipStorage;
	private final VideoMessageService videoMessages;
	private final ObjectMapper json;
	private final int weeklyLimit;
	private final int detectWeeklyLimit;

	public ReviewService(
			VideoReviewRequestRepository requests, VideoClipRepository clips, ReviewResultRepository results,
			ExerciseRepository exercises, FormCheckRepository formChecks, ClipStorage clipStorage,
			VideoMessageService videoMessages, ObjectMapper json,
			@Value("${app.review-weekly-limit}") int weeklyLimit,
			@Value("${app.review-detect-weekly-limit}") int detectWeeklyLimit) {
		this.requests = requests;
		this.clips = clips;
		this.results = results;
		this.exercises = exercises;
		this.formChecks = formChecks;
		this.clipStorage = clipStorage;
		this.videoMessages = videoMessages;
		this.json = json;
		this.weeklyLimit = weeklyLimit;
		this.detectWeeklyLimit = detectWeeklyLimit;
	}

	/**
	 * C4 — opt-in bắt buộc và tường minh: không có optIn=true thì không nhận
	 * clip, chứ không mặc định đồng ý. Giới hạn lượt/tuần theo §6.2 (con số ở
	 * config, Q8 của đặc tả còn treo). Lần nhận bài không trừ lượt chấm, có giới hạn riêng (người dùng chốt 12-01).
	 *
	 * Không có exerciseId = video gửi ở ô nhập khi chưa biết bài: chỉ nhận nhóm động tác (DETECT), bắt buộc gắn cuộc
	 * trò chuyện vì kết quả trả về thành tin nhắn (design-nhan-bai-video-v1 §5). Gửi trong cuộc trò chuyện thì lưu một
	 * tin của người tập kèm chữ gõ và số video.
	 */
	@Transactional
	public ReviewResponse create(UUID userId, UUID exerciseId, boolean optIn, UUID threadId, UUID parentRequestId,
			String note, List<MultipartFile> files) {
		if (!optIn) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần đồng ý gửi clip lên để chấm (optIn)");
		}
		if (files == null || files.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần ít nhất một clip");
		}
		if (files.size() > MAX_CLIPS) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tối đa " + MAX_CLIPS + " clip mỗi lần gửi");
		}
		boolean detect = exerciseId == null;
		if (detect && threadId == null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cần chọn bài tập trước khi gửi");
		}
		if (detect && parentRequestId != null) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Gửi thêm video phải kèm bài của lần chấm trước");
		}
		String text = note == null ? "" : note.strip();
		if (text.length() > MAX_NOTE_CHARS) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Chữ gửi kèm video quá dài");
		}
		Exercise exercise = null;
		if (!detect) {
			exercise = exercises.findById(exerciseId)
					.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài tập"));
			if (!exercise.isAnalyzable()) {
				throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bài này chưa hỗ trợ chấm form");
			}
		}
		if (threadId != null) {
			// Trước dòng yêu cầu chấm: khoá ngoại thread_id cần thread có trước. Cùng giao dịch, bị từ chối thì lùi theo.
			videoMessages.record(userId, threadId, text, files.size());
		}
		if (parentRequestId != null) {
			checkParent(userId, exerciseId, parentRequestId);
		}
		Instant weekAgo = Instant.now().minus(7, ChronoUnit.DAYS);
		if (detect && requests.countByUserIdAndKindAndCreatedAtAfter(userId, "DETECT", weekAgo) >= detectWeeklyLimit) {
			throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
					"Bạn đã gửi nhiều video chưa rõ bài trong 7 ngày qua. Bạn gõ tên bài muốn chấm rồi gửi lại video.");
		}
		if (!detect && requests.countByUserIdAndKindAndCreatedAtAfter(userId, "GRADE", weekAgo) >= weeklyLimit) {
			throw new ResponseStatusException(
					HttpStatus.TOO_MANY_REQUESTS, "Đã dùng hết " + weeklyLimit + " lượt chấm trong 7 ngày qua");
		}

		VideoReviewRequest request = requests.save(detect ? VideoReviewRequest.detect(userId, threadId)
				: new VideoReviewRequest(userId, exerciseId, threadId, parentRequestId));
		List<String> storedKeys = new ArrayList<>();
		deleteIfRolledBack(storedKeys);
		for (int i = 0; i < files.size(); i++) {
			MultipartFile file = files.get(i);
			String key = clipStorage.store(file);
			storedKeys.add(key);
			// Góc để trống: analyzer tự xác định rồi ghi vào features (design-cham-form-chat-v1 §5.1).
			clips.save(new VideoClip(request.getId(), key, null, file.getSize()));
		}
		return toResponse(request, exercise);
	}

	/**
	 * "Gửi thêm video": analyzer gộp video hợp lệ của lần trước, nên lần trước phải của chính người này (không đọc được
	 * số của người khác), cùng bài (số của bài khác chấm theo ngưỡng bài này là sai) và đã chấm xong (chưa có bộ số).
	 */
	private void checkParent(UUID userId, UUID exerciseId, UUID parentRequestId) {
		VideoReviewRequest parent = owned(userId, parentRequestId);
		if (!exerciseId.equals(parent.getExerciseId())) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Video gửi thêm phải cùng bài với lần chấm trước");
		}
		if (!List.of("DONE", "REJECTED").contains(parent.getStatus())) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lần chấm trước chưa xong");
		}
	}

	/**
	 * File clip ghi ra đĩa trước khi giao dịch chốt. Giao dịch lùi lại (clip sau ghi lỗi, DB lỗi lúc chốt) thì không còn
	 * dòng video_clips nào trỏ tới các file đã ghi, ClipCleanupJob chỉ dọn theo dòng nên không bao giờ thấy chúng.
	 * Còn sót: tiến trình chết giữa lúc ghi file và lúc chốt.
	 */
	private void deleteIfRolledBack(List<String> storedKeys) {
		TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
			@Override
			public void afterCompletion(int status) {
				if (status != STATUS_ROLLED_BACK) {
					return;
				}
				for (String key : storedKeys) {
					try {
						clipStorage.delete(key);
					} catch (RuntimeException e) {
						log.warn("Không xoá được clip {} của lần gửi bị huỷ", key, e);
					}
				}
			}
		});
	}

	public List<ReviewResponse> list(UUID userId) {
		List<VideoReviewRequest> mine = requests.findTop20ByUserIdOrderByCreatedAtDesc(userId);
		Map<UUID, Exercise> byId = exercises.findAllById(
				mine.stream().map(VideoReviewRequest::getExerciseId).filter(Objects::nonNull).distinct().toList())
				.stream().collect(Collectors.toMap(Exercise::getId, e -> e));
		return toResponses(mine, byId);
	}

	/** Các lần chấm của một cuộc trò chuyện, cũ trước (design-cham-form-chat-v1 §5.5). */
	public List<ReviewResponse> forThread(UUID userId, UUID threadId) {
		List<VideoReviewRequest> rows = requests.findByThreadIdOrderByCreatedAtAsc(threadId).stream()
				.filter(r -> r.getUserId().equals(userId)).toList();
		Map<UUID, Exercise> byId = exercises.findAllById(
				rows.stream().map(VideoReviewRequest::getExerciseId).filter(Objects::nonNull).distinct().toList())
				.stream().collect(Collectors.toMap(Exercise::getId, e -> e));
		return toResponses(rows, byId);
	}

	public ReviewResponse get(UUID userId, UUID id) {
		VideoReviewRequest request = owned(userId, id);
		return toResponse(request, request.getExerciseId() == null ? null
				: exercises.findById(request.getExerciseId()).orElse(null));
	}

	/** Nhóm động tác analyzer nhận ra ở lần nhận bài (features.detected.family); null khi chưa nhận ra. */
	public String detectedFamily(UUID userId, UUID id) {
		String features = owned(userId, id).getFeatures();
		if (features == null) {
			return null;
		}
		try {
			JsonNode family = json.readTree(features).path("detected").path("family");
			return family.isTextual() ? family.asText() : null;
		} catch (JsonProcessingException e) {
			log.warn("features hỏng ở lần nhận bài {}", id, e);
			return null;
		}
	}

	private VideoReviewRequest owned(UUID userId, UUID id) {
		return requests.findByIdAndUserId(id, userId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy yêu cầu chấm"));
	}

	private ReviewResponse toResponse(VideoReviewRequest request, Exercise exercise) {
		return toResponses(List.of(request), exercise == null ? Map.of() : Map.of(exercise.getId(), exercise)).get(0);
	}

	/**
	 * Kết quả, mã mục kiểm và góc quay của cả lô nạp bằng 3 query, không phải 3 query mỗi lần chấm: màn danh
	 * sách poll mỗi 5 s khi có lần đang chấm, người chấm nhiều lần thì mỗi lần poll thành hàng chục query.
	 */
	private List<ReviewResponse> toResponses(List<VideoReviewRequest> batch, Map<UUID, Exercise> exerciseById) {
		if (batch.isEmpty()) {
			return List.of();
		}
		List<UUID> ids = batch.stream().map(VideoReviewRequest::getId).toList();
		Map<UUID, List<ReviewResult>> rowsByRequest = results.findByRequestIdIn(ids).stream()
				.collect(Collectors.groupingBy(ReviewResult::getRequestId));
		// Kết quả rule cũ lấy code qua form_checks; mục do LLM chấm có name_vi, không gắn form_check.
		Map<UUID, String> codeByFormCheck = formChecks.findAllById(rowsByRequest.values().stream()
				.flatMap(List::stream).map(ReviewResult::getFormCheckId).filter(Objects::nonNull).distinct().toList())
				.stream().collect(Collectors.toMap(FormCheck::getId, FormCheck::getCode));
		Map<UUID, List<String>> neededByExercise = formChecks.findByExerciseIdInAndActiveTrue(batch.stream()
						.map(VideoReviewRequest::getExerciseId).filter(Objects::nonNull).distinct().toList())
				.stream().filter(c -> c.getView() != null)
				.collect(Collectors.groupingBy(FormCheck::getExerciseId,
						Collectors.collectingAndThen(
								Collectors.mapping(FormCheck::getView, Collectors.toCollection(TreeSet::new)), List::copyOf)));
		Map<UUID, List<String>> viewpointsByRequest = clips.findByRequestIdIn(ids).stream()
				.collect(Collectors.groupingBy(VideoClip::getRequestId,
						Collectors.mapping(VideoClip::getViewpoint, Collectors.toList())));

		return batch.stream().map(request -> {
			List<ReviewResponse.CheckResultResponse> checks = rowsByRequest.getOrDefault(request.getId(), List.of())
					.stream()
					.map(r -> new ReviewResponse.CheckResultResponse(
							r.getId(), r.getFormCheckId() == null ? null : codeByFormCheck.get(r.getFormCheckId()),
							r.getNameVi(), r.getVerdict(), r.getConfidence(), r.getMeasured(), r.getCueTextVi(),
							r.isPrimary()))
					.sorted(CHECK_ORDER)
					.toList();
			// Yêu cầu cũ gửi khi LLM còn đoán bài có thể không có bài; Map.of() ném lỗi khi tra khoá null.
			Exercise exercise = request.getExerciseId() == null ? null : exerciseById.get(request.getExerciseId());
			return new ReviewResponse(
					request.getId(), request.getExerciseId(),
					exercise == null ? null : exercise.getNameEn(),
					request.getStatus(), request.getRejectReason(), request.getError(),
					request.getCreatedAt(), request.getFinishedAt(),
					viewpointsByRequest.getOrDefault(request.getId(), List.of()),
					checks, request.getThreadId(), request.getParentRequestId(), clipResults(request.getFeatures()),
					request.getExerciseId() == null ? List.of()
							: neededByExercise.getOrDefault(request.getExerciseId(), List.of()),
					request.getKind());
		}).toList();
	}

	/** features.views của analyzer → kết luận từng video. Bộ số cũ (trước chấm trong trợ lý) không có "valid": coi là
	 *  hợp lệ, vì hồi đó analyzer chỉ lưu clip đã chấm được. */
	private List<ReviewResponse.ClipResultResponse> clipResults(String features) {
		if (features == null) {
			return List.of();
		}
		try {
			List<ReviewResponse.ClipResultResponse> out = new ArrayList<>();
			for (JsonNode view : json.readTree(features).path("views")) {
				out.add(new ReviewResponse.ClipResultResponse(view.path("clip").asInt(), view.path("view").asText(null),
						view.path("valid").asBoolean(true), view.path("reason").asText(null),
						view.path("message").asText(null)));
			}
			return out;
		} catch (JsonProcessingException e) {
			log.warn("features hỏng, bỏ qua kết luận từng video", e);
			return List.of();
		}
	}
}
