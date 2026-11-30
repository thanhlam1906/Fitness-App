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
		AssistantThread thread = threads.findById(threadId)
				.orElseGet(() -> new AssistantThread(threadId, userId, note.isEmpty() ? VIDEO_THREAD_TITLE : note));
		if (!thread.getUserId().equals(userId)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy cuộc trò chuyện");
		}
		thread.touch();
		threads.save(thread);
		AssistantMessage sent = new AssistantMessage(userId, threadId, "USER", note);
		sent.setCards(json.createObjectNode().put("kind", CardResponse.VIDEOS).put("count", videoCount).toString());
		messages.save(sent);
	}
}
