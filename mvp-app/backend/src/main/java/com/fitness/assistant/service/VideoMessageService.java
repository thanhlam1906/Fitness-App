package com.fitness.assistant.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.entity.AssistantThread;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.repository.AssistantThreadRepository;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Tin của người tập khi gửi video ở ô nhập (design-nhan-bai-video-v1 §5): chữ gõ kèm và số video, không lưu tên file.
 * Tách khỏi AssistantThreadService vì ReviewService gọi vào đây, mà AssistantThreadService đã phụ thuộc ReviewService.
 */
@Service
public class VideoMessageService {

	static final String VIDEO_THREAD_TITLE = "Gửi video chấm form";
	static final String PHOTO_THREAD_TITLE = "Gửi ảnh món ăn";

	private final AssistantThreadRepository threads;
	private final AssistantMessageRepository messages;
	private final ObjectMapper json;

	public VideoMessageService(AssistantThreadRepository threads, AssistantMessageRepository messages, ObjectMapper json) {
		this.threads = threads;
		this.messages = messages;
		this.json = json;
	}

	/**
	 * Cuộc mới chưa có dòng thread (video là tin đầu tiên) thì tạo với id client gửi, như AssistantService.ensureThread.
	 * Thread của người khác thì 404, không nói là có tồn tại. Chạy trong giao dịch của người gọi: lần gửi bị từ chối
	 * sau đó (hết lượt tuần) thì tin và thread cũng lùi theo.
	 */
	@Transactional
	public void record(UUID userId, UUID threadId, String note, int videoCount) {
		save(userId, threadId, note, VIDEO_THREAD_TITLE,
				json.createObjectNode().put("kind", CardResponse.VIDEOS).put("count", videoCount).toString());
	}

	/** Tin gửi ảnh món ăn (design-thuc-don-v1 §8.1): lưu chữ kèm và dấu PHOTO, KHÔNG lưu ảnh. */
	@Transactional
	public void recordPhoto(UUID userId, UUID threadId, String note) {
		save(userId, threadId, note, PHOTO_THREAD_TITLE, json.createObjectNode().put("kind", CardResponse.PHOTO).toString());
	}

	private void save(UUID userId, UUID threadId, String note, String defaultTitle, String cardKey) {
		AssistantThread thread = threads.findById(threadId)
				.orElseGet(() -> new AssistantThread(threadId, userId, note.isEmpty() ? defaultTitle : note));
		if (!thread.getUserId().equals(userId)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy cuộc trò chuyện");
		}
		thread.touch();
		threads.save(thread);
		AssistantMessage sent = new AssistantMessage(userId, threadId, "USER", note);
		sent.setCards(cardKey);
		messages.save(sent);
	}
}
