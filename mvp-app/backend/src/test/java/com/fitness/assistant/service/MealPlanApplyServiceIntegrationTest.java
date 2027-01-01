package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.entity.AssistantThread;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.repository.AssistantThreadRepository;
import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.MealAddRequest;
import com.fitness.nutrition.dto.MealPlanRequest;
import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.nutrition.dto.NutritionTargetRequest;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.nutrition.repository.MealEntryRepository;
import com.fitness.nutrition.service.FoodService;
import com.fitness.nutrition.service.MealPlanService;
import com.fitness.nutrition.service.MealService;
import com.fitness.nutrition.service.NutritionSettingsService;
import com.fitness.support.PostgresIntegrationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Nút "Đồng ý, thêm vào thực đơn" (design-dinh-duong-v1 §7.3 bước 6). Test không bọc giao dịch: lần áp dụng hỏng quay
 * lui thật, nhìn DB là thấy có ghi gì không.
 */
class MealPlanApplyServiceIntegrationTest extends PostgresIntegrationTest {

	private static final LocalDate TODAY = LocalDate.now();

	@Autowired
	private MealPlanApplyService apply;
	@Autowired
	private MealPlanService plans;
	@Autowired
	private MealService meals;
	@Autowired
	private FoodService foodService;
	@Autowired
	private NutritionSettingsService settings;
	@Autowired
	private CardService cards;
	@Autowired
	private FoodRepository foods;
	@Autowired
	private MealEntryRepository entries;
	@Autowired
	private AssistantMessageRepository messages;
	@Autowired
	private AssistantThreadRepository threads;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private TestRestTemplate rest;

	private Food food(String name) {
		return foods.save(new Food(name + " " + UUID.randomUUID(), "1 phần", new BigDecimal("500"), new BigDecimal("30"),
				new BigDecimal("60"), new BigDecimal("15"), "https://nguon.test"));
	}

	private UUID user(UUID id) {
		settings.setTarget(id, new NutritionTargetRequest(2400, 150, 67));
		return id;
	}

	private static MealPlanRequest.DayRequest day(LocalDate date, Food add, List<UUID> remove) {
		return new MealPlanRequest.DayRequest(date,
				List.of(new MealPlanRequest.MealRequest("DINNER", List.of(new MealPlanRequest.ItemRequest(add.getId(), null)))), remove);
	}

	private UUID message(UUID user, MealPlanResponse plan) {
		UUID thread = threads.save(new AssistantThread(UUID.randomUUID(), user, "thực đơn")).getId();
		AssistantMessage m = new AssistantMessage(user, thread, "ASSISTANT", "Mình đã lên thực đơn.");
		m.setCards(cards.keyOf(CardResponse.mealPlan(plan), null));
		return messages.save(m).getId();
	}

	private UUID planToday(UUID user, Food add) {
		return message(user, plans.propose(user, new MealPlanRequest(List.of(day(TODAY, add, List.of()))), TODAY));
	}

	private static void assertStatus(Runnable call, HttpStatus status, String reason) {
		assertThatThrownBy(call::run).isInstanceOfSatisfying(ResponseStatusException.class, e -> {
			assertThat(e.getStatusCode()).isEqualTo(status);
			assertThat(e.getReason()).isEqualTo(reason);
		});
	}

	@Test
	void dongY_themMonDuKien() {
		AuthedUser me = newAuthedUser(Role.USER);
		UUID user = user(me.userId());
		Food rice = food("Cơm gà");
		UUID message = planToday(user, rice);

		ResponseEntity<CardResponse> r = rest.exchange("/api/v1/assistant/messages/" + message + "/meal-plan",
				HttpMethod.POST, new HttpEntity<>(me.headers()), CardResponse.class);

		assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(r.getBody().mealPlan().status()).isEqualTo("APPLIED");
		assertThat(meals.day(user, TODAY).entries()).extracting(e -> e.foodId()).contains(rice.getId());
		assertThat(meals.day(user, TODAY).entries()).allSatisfy(e -> assertThat(e.eaten()).isFalse());
		// Mở lại cuộc trò chuyện vẫn thấy đã thêm.
		assertThat(cards.build(messages.findById(message).orElseThrow().getCards(), user).mealPlan().status())
				.isEqualTo("APPLIED");
	}

	@Test
	void dongYLanHai_409() {
		UUID user = user(newAuthedUser(Role.USER).userId());
		UUID message = planToday(user, food("Cơm gà"));
		apply.apply(user, message);
		int added = meals.day(user, TODAY).entries().size();

		assertStatus(() -> apply.apply(user, message), HttpStatus.CONFLICT, "Đã thêm vào thực đơn rồi");
		assertThat(meals.day(user, TODAY).entries()).hasSize(added);
	}

	/** Review Focus: lên ở cuộc A, sang cuộc B lên tiếp, quay lại A bấm đồng ý thì không ghi gì. */
	@Test
	void theCuKhacCuocTroChuyen_409() {
		UUID user = user(newAuthedUser(Role.USER).userId());
		UUID older = planToday(user, food("Cơm gà"));
		jdbc.update("UPDATE assistant_messages SET created_at = created_at - interval '1 minute' WHERE id = ?", older);
		planToday(user, food("Phở bò"));

		assertStatus(() -> apply.apply(user, older), HttpStatus.CONFLICT, "Đã có đề xuất mới");
		assertThat(meals.day(user, TODAY).entries()).isEmpty();
	}

	@Test
	void monDaTat_409_khongGhiGi() {
		UUID user = user(newAuthedUser(Role.USER).userId());
		Food tea = food("Trà sữa");
		UUID drop = meals.add(user, TODAY,
				List.of(new MealAddRequest.ItemRequest("LUNCH", tea.getId(), BigDecimal.ONE, false))).get(0).id();
		Food later = food("Bún bò");
		MealPlanResponse plan = plans.propose(user,
				new MealPlanRequest(List.of(day(TODAY, food("Cơm gà"), List.of(drop)), day(TODAY.plusDays(1), later, null))),
				TODAY);
		UUID message = message(user, plan);
		foodService.deactivate(later.getId());

		assertStatus(() -> apply.apply(user, message), HttpStatus.CONFLICT,
				"Thực đơn đã thay đổi, nhờ trợ lý lên lại giúp bạn");
		assertThat(entries.findById(drop)).isPresent();
		assertThat(meals.day(user, TODAY).entries()).hasSize(1);
		assertThat(cards.build(messages.findById(message).orElseThrow().getCards(), user).mealPlan().status())
				.isEqualTo("PROPOSED");
	}

	@Test
	void tinNguoiKhac_404() {
		UUID owner = user(newAuthedUser(Role.USER).userId());
		UUID message = planToday(owner, food("Cơm gà"));
		UUID other = newAuthedUser(Role.USER).userId();

		assertStatus(() -> apply.apply(other, message), HttpStatus.NOT_FOUND, "Không tìm thấy tin này");
	}

	@Test
	void tinKhongCoTheThucDon_400() {
		UUID user = newAuthedUser(Role.USER).userId();
		UUID thread = threads.save(new AssistantThread(UUID.randomUUID(), user, "hỏi")).getId();
		UUID message = messages.save(new AssistantMessage(user, thread, "ASSISTANT", "Chào bạn.")).getId();

		assertStatus(() -> apply.apply(user, message), HttpStatus.BAD_REQUEST, "Tin này không có thẻ thực đơn");
	}
}
