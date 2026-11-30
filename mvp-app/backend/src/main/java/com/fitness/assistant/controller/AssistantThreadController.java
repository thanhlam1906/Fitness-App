package com.fitness.assistant.controller;

import com.fitness.assistant.dto.MessageResponse;
import com.fitness.assistant.dto.PickRequest;
import com.fitness.assistant.dto.ThreadDetailResponse;
import com.fitness.assistant.dto.ThreadSummaryResponse;
import com.fitness.assistant.service.AssistantThreadService;
import com.fitness.assistant.service.FormCheckCommentService;
import com.fitness.common.CurrentUser;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Cuộc trò chuyện của người tập và chấm form trong trợ lý (design-cham-form-chat-v1 §5.4, §5.5). */
@RestController
@RequestMapping("/api/v1/assistant/threads")
public class AssistantThreadController {

	private final AssistantThreadService threadService;
	private final FormCheckCommentService commentService;
	private final CurrentUser currentUser;

	public AssistantThreadController(AssistantThreadService threadService, FormCheckCommentService commentService,
			CurrentUser currentUser) {
		this.threadService = threadService;
		this.commentService = commentService;
		this.currentUser = currentUser;
	}

	@GetMapping
	public List<ThreadSummaryResponse> list(@RequestParam(defaultValue = "0") int page) {
		return threadService.list(currentUser.id(), page);
	}

	@GetMapping("/{id}")
	public ThreadDetailResponse detail(@PathVariable UUID id) {
		return threadService.detail(currentUser.id(), id);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@PathVariable UUID id) {
		threadService.delete(currentUser.id(), id);
	}

	@PostMapping("/{id}/pick")
	public MessageResponse pick(@PathVariable UUID id, @Valid @RequestBody PickRequest request) {
		return threadService.pick(currentUser.id(), id, request.exerciseId());
	}

	@PostMapping("/{id}/reviews/{requestId}/comment")
	public MessageResponse comment(@PathVariable UUID id, @PathVariable UUID requestId) {
		return commentService.comment(currentUser.id(), id, requestId);
	}
}
