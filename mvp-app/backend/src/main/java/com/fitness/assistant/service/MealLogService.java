package com.fitness.assistant.service;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.MealLogRequest;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.service.MealService;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Nút "Ghi là đã ăn" trên thẻ ảnh hưởng (design-thuc-don-v1 §8.2). Ghi món qua MealService của nutrition (feature sở
 * hữu bảng), rồi đánh dấu thẻ đã ghi để không ghi lần hai.
 */
@Service
public class MealLogService {

	private final AssistantMessageRepository messages;
	private final CardService cards;
	private final MealService meals;

	public MealLogService(AssistantMessageRepository messages, CardService cards, MealService meals) {
		this.messages = messages;
		this.cards = cards;
		this.meals = meals;
	}

	@Transactional
	public CardResponse log(UUID userId, UUID messageId, MealLogRequest request) {
		AssistantMessage message = messages.findByIdForUpdate(messageId)
				.filter(m -> m.getUserId().equals(userId) && "ASSISTANT".equals(m.getRole()))
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy tin này"));
		CardResponse card = cards.build(message.getCards(), userId);
		if (card == null || !CardResponse.MEAL_IMPACT.equals(card.kind())) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tin này không có thẻ món ăn");
		}
		MealImpactResponse impact = card.mealImpact();
		if (impact.loggedMeal() != null) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Đã ghi các món này rồi");
		}
		// Ghi vào đúng ngày của thẻ (ngày lúc hỏi), không phải hôm nay: bấm ghi thẻ hôm qua thì món vào hôm qua.
		meals.add(userId, impact.date(), request.items().stream()
				.map(i -> new MealAddRequest.ItemRequest(request.meal(), i.foodId(), i.servings(), true)).toList());
		CardResponse logged = CardResponse.mealImpact(impact.logged(request.meal()));
		message.setCards(cards.keyOf(logged, null));
		messages.save(message);
		return logged;
	}
}
