package com.fitness.assistant.service;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.nutrition.service.MealPlanService;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Nút "Đồng ý, thêm vào thực đơn" trên thẻ thực đơn (design-dinh-duong-v1 §7.3 bước 6). Cùng khuôn MealLogService: khoá
 * tin, ghi qua nutrition, đánh dấu thẻ. Một giao dịch: một ngày hỏng thì không ngày nào được ghi.
 */
@Service
public class MealPlanApplyService {

	private final AssistantMessageRepository messages;
	private final CardService cards;
	private final MealPlanService plans;

	public MealPlanApplyService(AssistantMessageRepository messages, CardService cards, MealPlanService plans) {
		this.messages = messages;
		this.cards = cards;
		this.plans = plans;
	}

	@Transactional
	public CardResponse apply(UUID userId, UUID messageId) {
		AssistantMessage message = messages.findByIdForUpdate(messageId)
				.filter(m -> m.getUserId().equals(userId) && "ASSISTANT".equals(m.getRole()))
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tin này"));
		CardResponse card = cards.build(message.getCards(), userId);
		if (card == null || !CardResponse.MEAL_PLAN.equals(card.kind())) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tin này không có thẻ thực đơn");
		}
		MealPlanResponse plan = card.mealPlan();
		if ("APPLIED".equals(plan.status())) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Đã thêm vào thực đơn rồi");
		}
		// So với thẻ mới nhất chứ không chỉ nhìn trạng thái: thẻ mới vừa lưu mà chưa kịp đánh dấu thẻ cũ thì thẻ cũ
		// vẫn ghi "PROPOSED".
		boolean latest = messages.findLatestPendingPlan(userId).map(m -> m.getId().equals(messageId)).orElse(false);
		if (!"PROPOSED".equals(plan.status()) || !latest) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Đã có đề xuất mới");
		}
		plans.apply(userId, plan);
		CardResponse applied = CardResponse.mealPlan(plan.withStatus("APPLIED"));
		message.setCards(cards.keyOf(applied, null));
		messages.save(message);
		return applied;
	}
}
