package com.fitness.assistant.controller;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.MealLogRequest;
import com.fitness.assistant.service.MealLogService;
import com.fitness.common.CurrentUser;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** "Thêm vào thực đơn hôm nay" trên thẻ ảnh hưởng của một tin trợ lý (design-thuc-don-v1 §8.2). */
@RestController
@RequestMapping("/api/v1/assistant/messages")
public class MealLogController {

	private final MealLogService mealLog;
	private final CurrentUser currentUser;

	public MealLogController(MealLogService mealLog, CurrentUser currentUser) {
		this.mealLog = mealLog;
		this.currentUser = currentUser;
	}

	@PostMapping("/{messageId}/meal")
	public CardResponse log(@PathVariable UUID messageId, @Valid @RequestBody MealLogRequest request) {
		return mealLog.log(currentUser.id(), messageId, request);
	}
}
