package com.fitness.assistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.ExerciseCardResponse;
import com.fitness.assistant.dto.ExercisePickResponse;
import com.fitness.assistant.dto.FormCheckStartResponse;
import com.fitness.content.entity.Exercise;
import com.fitness.content.entity.FormCheck;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.content.repository.FormCheckRepository;
import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.review.service.ReviewService;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/**
 * Thẻ của tin trợ lý: lưu khoá (slug, exerciseId, requestId) vào assistant_messages.cards, mở lại thì dựng thẻ từ DB
 * (design-cham-form-chat-v1 §5.5). Bài admin sửa thì thẻ hiện bản mới; bài đã xoá hay lần chấm không còn thì GONE.
 */
@Service
public class CardService {

	private final ObjectMapper json;
	private final ExerciseRepository exercises;
	private final FormCheckRepository formChecks;
	private final ReviewService reviews;

	public CardService(ObjectMapper json, ExerciseRepository exercises, FormCheckRepository formChecks,
			ReviewService reviews) {
		this.json = json;
		this.exercises = exercises;
		this.formChecks = formChecks;
		this.reviews = reviews;
	}

	/** Bài chấm được: đang bật và có ít nhất một khớp đang bật. Bài nháp hay đã xoá không chấm. */
	public static boolean gradable(Exercise e) {
		return e.isActive() && e.isAnalyzable();
	}

	public CardResponse start(Exercise e) {
		List<String> views = List.copyOf(formChecks.findByExerciseIdAndActiveTrueOrderByPriority(e.getId()).stream()
				.map(FormCheck::getView).filter(Objects::nonNull).collect(Collectors.toCollection(TreeSet::new)));
		return CardResponse.start(new FormCheckStartResponse(e.getId(), e.getNameEn(), views, e.getFilmingGuide()));
	}

	public CardResponse pick(List<Exercise> found) {
		return CardResponse.pick(found.stream().map(e -> new ExercisePickResponse(e.getId(), e.getNameEn())).toList());
	}

	/** Khoá lưu DB của một thẻ; null khi không có thẻ. */
	public String keyOf(CardResponse card, UUID requestId) {
		if (card == null) {
			return null;
		}
		ObjectNode key = json.createObjectNode().put("kind", card.kind());
		switch (card.kind()) {
			case CardResponse.EXERCISE_GUIDE -> card.exercises().forEach(x -> key.withArray("slugs").add(x.slug()));
			case CardResponse.EXERCISE_PICK -> card.picks().forEach(p -> key.withArray("exerciseIds").add(p.id().toString()));
			case CardResponse.FORM_CHECK_START -> key.put("exerciseId", card.formCheck().exerciseId().toString());
			case CardResponse.FORM_CHECK_RESULT -> key.put("requestId", requestId.toString());
			case CardResponse.VIDEOS -> key.put("count", card.videoCount());
			// Ngoại lệ có chủ đích so với "chỉ lưu khoá": thẻ ảnh hưởng là dẫn chứng của câu trả lời lúc hỏi, dựng lại từ
			// thực đơn hiện tại sẽ cộng trùng món đã ghi và đổi số người tập đã thấy (design-thuc-don-v1 §8.2).
			case CardResponse.MEAL_IMPACT -> key.set("mealImpact", json.valueToTree(card.mealImpact()));
			// Cùng lý do: thẻ thực đơn là đề xuất lúc đó (món, khẩu phần, tổng), kèm trạng thái đã áp dụng hay đã có
			// đề xuất mới (design-dinh-duong-v1 §7.5).
			case CardResponse.MEAL_PLAN -> key.set("mealPlan", json.valueToTree(card.mealPlan()));
			case CardResponse.PHOTO -> {
				// Tin gửi ảnh: chỉ đánh dấu loại, không có gì khác để lưu.
			}
			default -> {
				return null;
			}
		}
		return key.toString();
	}

	public CardResponse build(String key, UUID userId) {
		if (key == null) {
			return null;
		}
		try {
			JsonNode k = json.readTree(key);
			return switch (k.path("kind").asText()) {
				case CardResponse.EXERCISE_GUIDE -> {
					List<ExerciseCardResponse> cards = ids(k.path("slugs")).stream().map(exercises::findBySlug)
							.flatMap(Optional::stream).filter(e -> e.isActive() || e.isDraft())
							.map(ExerciseCardResponse::from).toList();
					yield cards.isEmpty() ? CardResponse.gone() : CardResponse.guide(cards);
				}
				case CardResponse.EXERCISE_PICK -> {
					List<Exercise> found = exercises.findAllById(ids(k.path("exerciseIds")).stream().map(UUID::fromString)
							.toList()).stream().filter(CardService::gradable).toList();
					yield found.isEmpty() ? CardResponse.gone() : pick(found);
				}
				case CardResponse.FORM_CHECK_START -> exercises.findById(UUID.fromString(k.path("exerciseId").asText()))
						.filter(CardService::gradable).map(this::start).orElse(CardResponse.gone());
				case CardResponse.FORM_CHECK_RESULT -> CardResponse.result(
						reviews.get(userId, UUID.fromString(k.path("requestId").asText())));
				case CardResponse.VIDEOS -> CardResponse.videos(k.path("count").asInt());
				case CardResponse.MEAL_IMPACT -> CardResponse.mealImpact(
						json.treeToValue(k.get("mealImpact"), MealImpactResponse.class));
				case CardResponse.MEAL_PLAN -> CardResponse.mealPlan(
						json.treeToValue(k.get("mealPlan"), MealPlanResponse.class));
				case CardResponse.PHOTO -> CardResponse.photo();
				default -> null;
			};
		} catch (ResponseStatusException e) {
			return CardResponse.gone();
		} catch (Exception e) {
			return null;
		}
	}

	private static List<String> ids(JsonNode array) {
		List<String> out = new ArrayList<>();
		array.forEach(n -> out.add(n.asText()));
		return out;
	}
}
