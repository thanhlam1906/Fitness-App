package com.fitness.assistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.MealLogRequest;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.entity.AssistantThread;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.repository.AssistantThreadRepository;
import com.fitness.auth.entity.Role;
import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.nutrition.service.MealImpactService;
import com.fitness.support.PostgresIntegrationTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Nút "Thêm vào thực đơn hôm nay" trên thẻ ảnh hưởng (design-thuc-don-v1 §8.2): ghi một lần, số lấy từ DB. Món vào
 * thực đơn là dự kiến, chưa tích đã ăn (người dùng chọn 12-02).
 */
class MealLogServiceIntegrationTest extends PostgresIntegrationTest {

	private static final LocalDate DAY = LocalDate.of(2026, 12, 1);

	@Autowired
	private MealLogService mealLog;
	@Autowired
	private MealImpactService impacts;
	@Autowired
	private CardService cards;
	@Autowired
	private FoodRepository foods;
	@Autowired
	private AssistantMessageRepository messages;
	@Autowired
	private AssistantThreadRepository threads;
	@Autowired
	private JdbcTemplate jdbc;

	private Food food(String name, String kcal) {
		return foods.save(new Food(name + " " + UUID.randomUUID(), "1 tô", new BigDecimal(kcal), BigDecimal.TEN,
				BigDecimal.TEN, BigDecimal.ONE, "https://nguon.test"));
	}

	private UUID messageWithCard(UUID user, Food food) {
		UUID thread = threads.save(new AssistantThread(UUID.randomUUID(), user, "ảnh món")).getId();
		MealImpactResponse impact = impacts.impact(user, DAY, List.of(food), List.of(BigDecimal.ONE), List.of());
		AssistantMessage m = new AssistantMessage(user, thread, "ASSISTANT", "Mình thấy món.");
		m.setCards(cards.keyOf(CardResponse.mealImpact(impact), null));
		return messages.save(m).getId();
	}

	private static MealLogRequest request(String meal, UUID foodId) {
		return new MealLogRequest(meal, List.of(new MealLogRequest.ItemRequest(foodId, BigDecimal.ONE)));
	}

	private static void assertStatus(Runnable call, HttpStatus status) {
		assertThatThrownBy(call::run).isInstanceOfSatisfying(ResponseStatusException.class,
				e -> assertThat(e.getStatusCode()).isEqualTo(status));
	}

	@Test
	void themVaoThucDon_chuaTichDaAn_vaDanhDauThe() {
		UUID user = newAuthedUser(Role.USER).userId();
		Food pho = food("Phở bò", "450");
		UUID message = messageWithCard(user, pho);

		CardResponse card = mealLog.log(user, message, request("LUNCH", pho.getId()));

		assertThat(card.mealImpact().loggedMeal()).isEqualTo("LUNCH");
		assertThat(jdbc.queryForObject("SELECT count(*) FROM meal_entries WHERE user_id = ? AND eat_date = ? AND NOT eaten",
				Integer.class, user, DAY)).isEqualTo(1);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM meal_entries WHERE user_id = ? AND eaten", Integer.class, user))
				.isZero();
		String saved = messages.findById(message).orElseThrow().getCards();
		assertThat(cards.build(saved, user).mealImpact().loggedMeal()).isEqualTo("LUNCH");
	}

	@Test
	void ghiHaiLan_409() {
		UUID user = newAuthedUser(Role.USER).userId();
		Food pho = food("Phở bò", "450");
		UUID message = messageWithCard(user, pho);
		mealLog.log(user, message, request("LUNCH", pho.getId()));

		assertStatus(() -> mealLog.log(user, message, request("LUNCH", pho.getId())), HttpStatus.CONFLICT);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM meal_entries WHERE user_id = ?", Integer.class, user))
				.isEqualTo(1);
	}

	@Test
	void tinCuaNguoiKhac_404() {
		Food pho = food("Phở bò", "450");
		UUID message = messageWithCard(newAuthedUser(Role.USER).userId(), pho);

		assertStatus(() -> mealLog.log(newAuthedUser(Role.USER).userId(), message, request("LUNCH", pho.getId())),
				HttpStatus.NOT_FOUND);
	}

	@Test
	void tinKhongCoTheMealImpact_400() {
		UUID user = newAuthedUser(Role.USER).userId();
		UUID thread = threads.save(new AssistantThread(UUID.randomUUID(), user, "hỏi lịch")).getId();
		UUID message = messages.save(new AssistantMessage(user, thread, "ASSISTANT", "Tuần này 3 buổi.")).getId();

		assertStatus(() -> mealLog.log(user, message, request("LUNCH", food("Xôi", "300").getId())),
				HttpStatus.BAD_REQUEST);
	}

	@Test
	void doiMonTrenThe_ghiTheoMonMoi() {
		UUID user = newAuthedUser(Role.USER).userId();
		UUID message = messageWithCard(user, food("Phở bò", "450"));
		Food ga = food("Phở gà", "380");

		mealLog.log(user, message, request("DINNER", ga.getId()));

		assertThat(jdbc.queryForObject("SELECT kcal FROM meal_entries WHERE user_id = ? AND food_id = ?",
				BigDecimal.class, user, ga.getId())).isEqualByComparingTo("380");
		// Review 12-01: thẻ đã ghi phải hiện đúng món đã ghi (phở gà), không phải món AI nhận lúc đầu.
		var card = cards.build(messages.findById(message).orElseThrow().getCards(), user);
		assertThat(card.mealImpact().loggedItems()).extracting(i -> i.nameVi()).containsExactly(ga.getNameVi());
		assertThat(card.mealImpact().items()).extracting(i -> i.foodId()).doesNotContain(ga.getId());
	}
}
