package com.fitness.stretch.service;

import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.stretch.dto.StretchDayResponse;
import com.fitness.stretch.dto.StretchDoneRequest;
import com.fitness.stretch.dto.StretchResponse;
import com.fitness.stretch.entity.StretchLog;
import com.fitness.stretch.repository.StretchLogRepository;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Khối giãn cơ ngày nghỉ (doc/design-gian-co-ngay-nghi-v1.md). Năm bài cố định, phủ các nhóm cơ chương trình hay
 * tập; chỉ bài ngực cần một cây gậy, dùng khăn dài thay được. Lấy bài theo mã chứ không theo cờ is_active/is_draft: dev còn để nháp,
 * production đã bật cả thư viện.
 */
@Service
public class StretchService {

	/** Giây giữ do code đặt, người dùng duyệt qua mockup 12-30; bài hai bên thì giữ mỗi bên chừng ấy. */
	private record Stretch(String slug, int holdSeconds, boolean perSide) {
	}

	private static final List<Stretch> ROUTINE = List.of(
			new Stretch("hamstring-stretch", 30, true),
			new Stretch("lying-side-quads-stretch", 30, true),
			new Stretch("seated-glute-stretch", 30, true),
			new Stretch("chest-and-front-of-shoulder-stretch", 30, false),
			new Stretch("kneeling-lat-stretch", 30, true));

	private final ExerciseRepository exercises;
	private final StretchLogRepository logs;

	public StretchService(ExerciseRepository exercises, StretchLogRepository logs) {
		this.exercises = exercises;
		this.logs = logs;
	}

	public StretchDayResponse day(UUID userId, LocalDate date) {
		Map<String, Exercise> bySlug = exercises.findBySlugIn(ROUTINE.stream().map(Stretch::slug).toList()).stream()
				.collect(Collectors.toMap(Exercise::getSlug, Function.identity()));
		Set<UUID> done = logs.findByUserIdAndDoneOn(userId, date).stream()
				.map(StretchLog::getExerciseId).collect(Collectors.toSet());
		// Bài bị xoá khỏi kho thì bỏ qua, bốn bài còn lại vẫn giãn được.
		return new StretchDayResponse(ROUTINE.stream().filter(s -> bySlug.containsKey(s.slug())).map(s -> {
			Exercise e = bySlug.get(s.slug());
			return new StretchResponse(s.slug(), name(e), s.holdSeconds(), s.perSide(), List.of(e.getStepsVi()),
					e.getUpdatedAt(), done.contains(e.getId()));
		}).toList());
	}

	@Transactional
	public void markDone(UUID userId, StretchDoneRequest request) {
		if (ROUTINE.stream().noneMatch(s -> s.slug().equals(request.slug()))) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không có bài giãn này");
		}
		Exercise e = exercises.findBySlug(request.slug())
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không có bài giãn này"));
		logs.markDone(userId, request.date(), e.getId());
	}

	private static String name(Exercise e) {
		return e.getNameVi() == null || e.getNameVi().isBlank() ? e.getNameEn() : e.getNameVi();
	}
}
