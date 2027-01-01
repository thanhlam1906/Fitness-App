package com.fitness.assistant.service.tools;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.ExerciseCardResponse;
import com.fitness.auth.entity.Role;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.repository.FoodRepository;
import com.fitness.program.entity.LoadDecision;
import com.fitness.program.entity.Program;
import com.fitness.program.entity.ScheduledExercise;
import com.fitness.program.entity.ScheduledWorkout;
import com.fitness.program.repository.LoadDecisionRepository;
import com.fitness.program.repository.ProgramRepository;
import com.fitness.program.repository.ScheduledExerciseRepository;
import com.fitness.program.repository.ScheduledWorkoutRepository;
import com.fitness.support.PostgresIntegrationTest;
import com.fitness.workout.entity.SetLog;
import com.fitness.workout.entity.WorkoutSession;
import com.fitness.workout.repository.SetLogRepository;
import com.fitness.workout.repository.WorkoutSessionRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * §9.1: bất biến quan trọng nhất của nhóm tool là KHÔNG tool nào nhận userId —
 * mỗi test set SecurityContext cho một user rồi khẳng định tool chỉ thấy dữ
 * liệu của đúng user đó, kể cả khi user khác có dữ liệu cùng bài tập.
 */
class AssistantToolsIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private AssistantTools tools;
	@Autowired
	private ProgramRepository programs;
	@Autowired
	private ScheduledWorkoutRepository scheduledWorkouts;
	@Autowired
	private ScheduledExerciseRepository scheduledExercises;
	@Autowired
	private ExerciseRepository exercises;
	@Autowired
	private LoadDecisionRepository loadDecisions;
	@Autowired
	private WorkoutSessionRepository workoutSessions;
	@Autowired
	private SetLogRepository setLogs;
	@Autowired
	private JdbcTemplate jdbc;
	@Autowired
	private ToolCallLog toolCallLog;

	// DB Testcontainers dùng chung mọi test class: bài thử chèn bằng JDBC rồi xoá, không sửa bài seed.
	@AfterEach
	void cleanExerciseLookupFixtures() {
		jdbc.update("DELETE FROM exercises WHERE slug LIKE 'tra-bai-test-%'");
		toolCallLog.clear();
	}

	@Test
	void getSchedule_countsByStatusAndLabel_onlyCurrentUser_withinRange() {
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID pushUpId = exercises.findBySlug("push-up").orElseThrow().getId();
		UUID me = newAuthedUser(Role.USER).userId();
		UUID otherUser = newAuthedUser(Role.USER).userId();
		LocalDate today = LocalDate.now();

		Program myProgram = programs.save(
				new Program(me, null, "{}", new Short[] {6, 7}, today.minusDays(10)));
		Program otherProgram = programs.save(
				new Program(otherUser, null, "{}", new Short[0], today.minusDays(10)));

		saveWorkout(myProgram.getId(), today.minusDays(7), "Dưới", squatId, new BigDecimal("60.00")); // quá hạn → bỏ lỡ
		ScheduledWorkout done = saveWorkout(myProgram.getId(), today.minusDays(3), "Dưới", squatId,
				new BigDecimal("60.00"));
		done.updateStatus("DONE");
		scheduledWorkouts.save(done);
		saveWorkout(myProgram.getId(), today.plusDays(1), "Dưới", squatId, new BigDecimal("62.50"));
		saveWorkout(myProgram.getId(), today.plusDays(8), "Trên", pushUpId, null);
		saveWorkout(myProgram.getId(), today.minusDays(30), "Trên", pushUpId, null); // ngoài khoảng hỏi
		saveWorkout(otherProgram.getId(), today.plusDays(1), "Trên", squatId, new BigDecimal("999.00")); // người khác

		asUser(me);
		AssistantTools.ScheduleRange r = tools.getSchedule(
				today.minusDays(14).toString(), today.plusDays(20).toString(), null);

		assertThat(r.hasActiveProgram()).isTrue();
		assertThat(r.error()).isNull();
		assertThat(r.total()).isEqualTo(4);
		assertThat(r.byStatus()).containsEntry("PLANNED", 2).containsEntry("DONE", 1).containsEntry("MISSED", 1)
				.containsEntry("SKIPPED", 0);
		assertThat(r.byLabel()).containsEntry("Dưới", 3).containsEntry("Trên", 1);
		assertThat(r.workouts()).extracting(AssistantTools.ScheduleDay::status)
				.containsExactly("MISSED", "DONE", "PLANNED", "PLANNED");
		assertThat(r.programEnd()).isEqualTo(today.plusDays(8));
		assertThat(r.rangeBeyondProgram()).isTrue();
		assertThat(r.restDays()).containsExactly("Thứ 7", "Chủ nhật");
		assertThat(r.nextWorkout().date()).isEqualTo(today.plusDays(1));
		assertThat(r.workouts()).flatExtracting(AssistantTools.ScheduleDay::exercises)
				.extracting(AssistantTools.ExerciseTarget::loadKg).doesNotContain(new BigDecimal("999.00"));
		// Đích rep một số thì đưa cho model đúng một số: đưa hai số bằng nhau thì trợ lý viết "5-5 rep".
		assertThat(r.nextWorkout().exercises()).extracting(AssistantTools.ExerciseTarget::reps).containsExactly("5");
	}

	@Test
	void getSchedule_repsTheoKhoang_ghiLienMotChuoi() {
		UUID pushUpId = exercises.findBySlug("push-up").orElseThrow().getId();
		UUID me = newAuthedUser(Role.USER).userId();
		LocalDate today = LocalDate.now();
		Program p = programs.save(new Program(me, null, "{}", new Short[0], today));
		ScheduledWorkout workout = scheduledWorkouts.save(new ScheduledWorkout(p.getId(), today, (short) 1, "Trên"));
		scheduledExercises.save(new ScheduledExercise(workout.getId(), pushUpId, (short) 1, (short) 3, (short) 8,
				(short) 15, null, (short) 60));

		asUser(me);
		assertThat(tools.getSchedule(today.toString(), today.toString(), null).workouts().get(0).exercises())
				.extracting(AssistantTools.ExerciseTarget::reps).containsExactly("8–15");
	}

	@Test
	void getSchedule_exerciseFilter_appliesToEveryCount() {
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID pushUpId = exercises.findBySlug("push-up").orElseThrow().getId();
		UUID me = newAuthedUser(Role.USER).userId();
		LocalDate today = LocalDate.now();
		Program p = programs.save(new Program(me, null, "{}", new Short[0], today));
		saveWorkout(p.getId(), today, "Trên", pushUpId, null);
		saveWorkout(p.getId(), today.plusDays(1), "Dưới", squatId, new BigDecimal("60.00"));
		saveWorkout(p.getId(), today.plusDays(2), "Trên", pushUpId, null);
		saveWorkout(p.getId(), today.plusDays(3), "Dưới", squatId, new BigDecimal("62.50"));

		asUser(me);
		AssistantTools.ScheduleRange r = tools.getSchedule(
				today.toString(), today.plusDays(6).toString(), "SQUAT gánh");

		assertThat(r.total()).isEqualTo(2);
		assertThat(r.byStatus()).containsEntry("PLANNED", 2);
		assertThat(r.workouts()).extracting(AssistantTools.ScheduleDay::date)
				.containsExactly(today.plusDays(1), today.plusDays(3));
		assertThat(r.nextWorkout().date()).isEqualTo(today.plusDays(1)); // buổi squat gần nhất, không phải buổi hôm nay
		assertThat(r.matchedExercises()).containsExactly("Barbell Back Squat");

		assertThat(tools.getSchedule(today.toString(), today.plusDays(6).toString(), "deadlift").matchedExercises())
				.isEmpty();
	}

	@Test
	void getSchedule_noActiveProgram_and_invalidRange() {
		UUID me = newAuthedUser(Role.USER).userId();
		asUser(me);
		LocalDate today = LocalDate.now();

		assertThat(tools.getSchedule(today.toString(), today.toString(), null).hasActiveProgram()).isFalse();

		programs.save(new Program(me, null, "{}", new Short[0], today));
		assertThat(tools.getSchedule(today.toString(), today.minusDays(1).toString(), null).error()).isNotNull();
		assertThat(tools.getSchedule(today.toString(), today.plusDays(200).toString(), null).error()).isNotNull();
		assertThat(tools.getSchedule("thang-10", today.toString(), null).error()).isNotNull();
	}

	@Test
	void explainLoadChange_returnsOnlyCurrentUsersDecision_forSameExercise() {
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID me = newAuthedUser(Role.USER).userId();
		UUID otherUser = newAuthedUser(Role.USER).userId();
		Program myProgram = programs.save(new Program(me, null, "{}", new Short[0], LocalDate.now()));
		Program otherProgram = programs.save(new Program(otherUser, null, "{}", new Short[0], LocalDate.now()));

		loadDecisions.save(new LoadDecision(otherUser, otherProgram.getId(), squatId, LocalDate.now(), "UP",
				new BigDecimal("999.00"), "double_progression", "{}", "Lời giải thích của người khác — không được lộ"));
		loadDecisions.save(new LoadDecision(me, myProgram.getId(), squatId, LocalDate.now(), "DOWN",
				new BigDecimal("-2.50"), "pain_rule", "{}", "Giảm tải vì bạn báo đau ở buổi trước."));

		asUser(me);
		AssistantTools.LoadChangeExplanation result = tools.explainLoadChange("barbell-back-squat");

		assertThat(result.decisionFound()).isTrue();
		assertThat(result.direction()).isEqualTo("DOWN");
		assertThat(result.explanation()).isEqualTo("Giảm tải vì bạn báo đau ở buổi trước.");
	}

	@Test
	void explainLoadChange_unknownSlug_saysNotFound_withoutCallingLlm() {
		asUser(newAuthedUser(Role.USER).userId());

		AssistantTools.LoadChangeExplanation result = tools.explainLoadChange("khong-ton-tai");

		assertThat(result.exerciseFound()).isFalse();
	}

	@Test
	void getProgressSummary_aggregatesOnlyCurrentUsersSessions() {
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		UUID me = newAuthedUser(Role.USER).userId();
		UUID otherUser = newAuthedUser(Role.USER).userId();

		WorkoutSession mySession = saveFinishedSession(me, (short) 8);
		saveSetLog(mySession.getId(), squatId, (short) 5, new BigDecimal("60.00"));
		saveFinishedSession(otherUser, (short) 3); // không được lẫn vào trung bình của tôi

		asUser(me);
		AssistantTools.ProgressSummary summary = tools.getProgressSummary(4);

		assertThat(summary.sessionsStarted()).isEqualTo(1);
		assertThat(summary.sessionsFinished()).isEqualTo(1);
		assertThat(summary.totalTonnageKg()).isEqualByComparingTo(new BigDecimal("300.00")); // 60kg x 5 reps
		assertThat(summary.avgSessionRpe()).isEqualTo(8.0);
	}

	// ── findExerciseGuide: tra bài theo tên (design-thu-vien-bai-v1 §7.1) ──

	@Test
	void findExerciseGuide_tenDung_motBai() {
		List<ExerciseCardResponse> cards = tools.findExerciseGuide("Push-up").exercises();

		assertThat(cards).hasSize(1);
		assertThat(cards.get(0).slug()).isEqualTo("push-up");
		assertThat(cards.get(0).stepsVi()).isNotEmpty();
	}

	@Test
	void findExerciseGuide_tenVietBaiCu_motBai() {
		List<ExerciseCardResponse> cards = tools.findExerciseGuide("Chống đẩy").exercises();

		assertThat(cards).extracting(ExerciseCardResponse::slug).containsExactly("push-up");
	}

	@Test
	void findExerciseGuide_boDauCauVaKhoangTrang_khopDung() {
		// Bài gần tên chen vào nếu "push up" không được coi là khớp đúng "Push-up".
		insertExercise("push up wide grip", false, true);

		List<ExerciseCardResponse> cards = tools.findExerciseGuide("push up").exercises();

		assertThat(cards).extracting(ExerciseCardResponse::slug).containsExactly("push-up");
	}

	@Test
	void findExerciseGuide_tenGan_toiDaBa() {
		insertCableFixtures();

		List<ExerciseCardResponse> cards = tools.findExerciseGuide("cable crossover").exercises();

		assertThat(cards).hasSizeBetween(1, 3);
		assertThat(cards).extracting(ExerciseCardResponse::nameEn)
				.allSatisfy(name -> assertThat(name).containsIgnoringCase("cable"))
				.doesNotContain("deleted cable crossover");
	}

	@Test
	void findExerciseGuide_baiChuaDuyet_tra() {
		insertCableFixtures();

		List<ExerciseCardResponse> cards = tools.findExerciseGuide("cable upper chest crossovers").exercises();

		assertThat(cards).extracting(ExerciseCardResponse::nameEn).containsExactly("cable upper chest crossovers");
	}

	@Test
	void findExerciseGuide_baiDaXoa_goDungTenVanRong() {
		insertCableFixtures();

		// Gõ đúng tên bài đã xoá: nhánh "khớp đúng" không được trả nó. Các bài cable chưa duyệt gần tên thì vẫn
		// hiện (khớp gần đúng), nên không đòi danh sách rỗng, chỉ đòi không có bài đã xoá.
		assertThat(tools.findExerciseGuide("deleted cable crossover").exercises())
				.extracting(ExerciseCardResponse::nameEn).doesNotContain("deleted cable crossover");
	}

	@Test
	void findExerciseGuide_khongCo_rong() {
		assertThat(tools.findExerciseGuide("zzqx wobble").exercises()).isEmpty();
	}

	@Test
	void findExerciseGuide_tenRong_rong() {
		insertCableFixtures(); // bài chưa duyệt không có tên Việt: tên rỗng không được khớp đúng chúng

		assertThat(tools.findExerciseGuide("  ").exercises()).isEmpty();
	}

	@Test
	void findExerciseGuide_danModelTraLoiNgan_ngayTrongKetQua() {
		AssistantTools.ExerciseLookupResult found = tools.findExerciseGuide("Push-up");
		assertThat(found.instruction()).isEqualTo(AssistantTools.INSTRUCTION_FOUND)
				.contains("1–2 câu").contains("KHÔNG dùng markdown");

		AssistantTools.ExerciseLookupResult empty = tools.findExerciseGuide("zzqx wobble");
		assertThat(empty.instruction()).isEqualTo(AssistantTools.INSTRUCTION_EMPTY)
				.contains("gợi ý gõ tên tiếng Anh");
	}

	@Test
	void findExerciseGuide_instructionKhongLamCanCuChoNumberGuard() {
		toolCallLog.clear();

		// Nhánh có kết quả: chỉ INSTRUCTION_FOUND có "1–2" (INSTRUCTION_EMPTY không có số nào).
		tools.findExerciseGuide("Push-up");

		// "1–2 câu" trong instruction mà lọt vào contextText thì NumberGuard coi 1 và 2 là số có căn cứ.
		assertThat(toolCallLog.contextText()).doesNotContain("1–2").doesNotContain("KHÔNG dùng markdown");
	}

	@Test
	void findExerciseGuide_mocGioSuaBaiChiODenApp() {
		toolCallLog.clear();

		List<ExerciseCardResponse> forModel = tools.findExerciseGuide("Push-up").exercises();

		// Mốc giờ có năm, tháng, giờ, phút: lọt vào căn cứ hay tới tay model thì số bịa trùng nó qua được NumberGuard.
		assertThat(forModel).extracting(ExerciseCardResponse::imageVersion).containsOnlyNulls();
		assertThat(toolCallLog.contextText()).doesNotContain(String.valueOf(LocalDate.now().getYear()));
		// Thẻ cho app vẫn mang mốc này để trình duyệt giữ ảnh.
		assertThat(toolCallLog.exerciseCards()).extracting(ExerciseCardResponse::imageVersion).doesNotContainNull();
	}

	@Test
	void findExerciseGuide_ghiThe() {
		toolCallLog.clear();

		tools.findExerciseGuide("Push-up");

		assertThat(toolCallLog.exerciseCards()).extracting(ExerciseCardResponse::slug).containsExactly("push-up");
		assertThat(toolCallLog.toolNames()).contains("findExerciseGuide");
	}

	private void insertCableFixtures() {
		insertExercise("cable cross-over variation", false, true);
		insertExercise("cable upper chest crossovers", false, true);
		insertExercise("cable standing up straight crossovers", false, true);
		insertExercise("cable rope crossover seated row", false, true);
		insertExercise("deleted cable crossover", false, false);
	}

	private void insertExercise(String nameEn, boolean active, boolean draft) {
		jdbc.update("INSERT INTO exercises (slug, name_en, is_active, is_draft) VALUES (?, ?, ?, ?)",
				"tra-bai-test-" + UUID.randomUUID(), nameEn, active, draft);
	}

	private ScheduledWorkout saveWorkout(UUID programId, LocalDate date, String label, UUID exerciseId,
			BigDecimal loadKg) {
		ScheduledWorkout workout = scheduledWorkouts.save(new ScheduledWorkout(programId, date, (short) 1, label));
		scheduledExercises.save(
				new ScheduledExercise(workout.getId(), exerciseId, (short) 1, (short) 3, (short) 5, (short) 5,
						loadKg, (short) 180));
		return workout;
	}

	private WorkoutSession saveFinishedSession(UUID userId, short rpe) {
		WorkoutSession session = new WorkoutSession(userId, null);
		session.finish(rpe);
		return workoutSessions.save(session);
	}

	private void saveSetLog(UUID sessionId, UUID exerciseId, short reps, BigDecimal loadKg) {
		SetLog log = new SetLog(sessionId, exerciseId, (short) 0);
		log.apply(reps, reps, loadKg, (short) 8, false, null);
		setLogs.save(log);
	}

	@Autowired
	private FoodRepository foods;

	/** "Ăn thêm món X thì sao" (design-thuc-don-v1 §8.3): code tính, tool trả số đã định dạng cho model dùng. */
	@Autowired
	private com.fitness.nutrition.service.NutritionSettingsService nutritionSettings;
	@Autowired
	private com.fitness.assistant.repository.AssistantThreadRepository threads;
	@Autowired
	private com.fitness.assistant.repository.AssistantMessageRepository messages;
	@Autowired
	private com.fitness.assistant.service.CardService cards;
	@Autowired
	private com.fitness.nutrition.service.MealService mealService;

	// ── Lên thực đơn (design-dinh-duong-v1 §7.3) ──

	/** Người dùng có mức ăn tự đặt 2.400 calo. */
	private UUID planUser() {
		UUID userId = newAuthedUser(Role.USER).userId();
		asUser(userId);
		nutritionSettings.setTarget(userId, new com.fitness.nutrition.dto.NutritionTargetRequest(2400, 150, 67));
		toolCallLog.clear();
		return userId;
	}

	private Food planFood() {
		return foods.save(new Food("Cơm gà thử " + UUID.randomUUID(), "1 đĩa", new BigDecimal("600"),
				new BigDecimal("35"), new BigDecimal("75"), new BigDecimal("18"), "https://nguon.test"));
	}

	/** Mã ngắn của món như mô hình thấy trong mealPlanContext. */
	private String codeOf(Food f) {
		return tools.mealPlanContext(null, null).foods().stream().filter(l -> l.nameVi().equals(f.getNameVi()))
				.findFirst().orElseThrow().code();
	}

	/**
	 * Mã một món ngọt: mealPlanContext chỉ đưa đồ ngọt khi câu hỏi gọi tên nó. Đồ ngọt trợ lý tự chọn là lỗi code không
	 * tự ghép bù được, dùng để thử đường báo lỗi.
	 */
	private String sweetCode() {
		Food f = foods.save(new Food("Nước ngọt thử " + UUID.randomUUID(), "1 ly", new BigDecimal("110"),
				new BigDecimal("2"), new BigDecimal("26"), BigDecimal.ZERO, "https://nguon.test", "SWEET"));
		toolCallLog.setQuestion(f.getNameVi());
		String code = codeOf(f);
		toolCallLog.setQuestion(null);
		return code;
	}

	/** Thẻ thực đơn đang chờ đồng ý, lưu như AssistantService lưu; trả cuộc trò chuyện chứa thẻ. */
	private UUID pendingCard(UUID userId) {
		return pendingCard(userId, planFood());
	}

	private UUID pendingCard(UUID userId, Food food) {
		tools.proposeMealPlan(today(codeOf(food), null, null));
		return savePendingCard(userId);
	}

	/** Lưu thẻ vừa dựng trong lượt thành thẻ đang chờ của một cuộc trò chuyện mới. */
	private UUID savePendingCard(UUID userId) {
		UUID thread = threads.save(new com.fitness.assistant.entity.AssistantThread(UUID.randomUUID(), userId, "thực đơn"))
				.getId();
		com.fitness.assistant.entity.AssistantMessage m = new com.fitness.assistant.entity.AssistantMessage(userId, thread,
				"ASSISTANT", "Mình đã lên thực đơn.");
		m.setCards(cards.keyOf(toolCallLog.card(), null));
		messages.save(m);
		toolCallLog.clear();
		return thread;
	}

	private static List<AssistantTools.PlanDay> today(String foodId, Boolean named, Double servings) {
		return List.of(new AssistantTools.PlanDay(LocalDate.now().toString(), List.of(new AssistantTools.PlanMeal(
				"LUNCH", List.of(new AssistantTools.PlanFood(foodId, named, servings)))), null));
	}

	/**
	 * Eval 12-31 vòng 22: mô hình chỉ thấy MAIN cho cả phở lẫn cơm trắng, SIDE cho cả canh lẫn ức gà, nên lần gửi đầu
	 * vấp 8-16 lỗi (bữa chỉ cơm trắng, canh làm bữa phụ), sửa tới lúc hết giờ. Bối cảnh nêu thẳng món nền và canh.
	 */
	@Test
	void mealPlanContext_neuMonNenVaCanh() {
		planUser();
		Food rice = foods.save(new Food("Cơm trắng thử " + UUID.randomUUID(), "1 chén", new BigDecimal("204"),
				new BigDecimal("4"), new BigDecimal("45"), BigDecimal.ZERO, "https://nguon.test", "MAIN"));
		Food soup = foods.save(new Food("Canh thử " + UUID.randomUUID(), "1 bát", new BigDecimal("80"),
				new BigDecimal("7"), new BigDecimal("5"), new BigDecimal("3"), "https://nguon.test", "SIDE"));
		Food dish = planFood();

		AssistantTools.MealPlanContextResult r = tools.mealPlanContext(null, null);

		java.util.Map<String, String> kinds = r.foods().stream()
				.collect(java.util.stream.Collectors.toMap(AssistantTools.PlanFoodLine::nameVi, AssistantTools.PlanFoodLine::kind));
		assertThat(kinds).containsEntry(rice.getNameVi(), "BASE").containsEntry(soup.getNameVi(), "SOUP")
				.containsEntry(dish.getNameVi(), "MAIN");
		assertThat(r.instruction()).contains("BASE").contains("SOUP");
		toolCallLog.clear();
	}

	@Test
	void proposeMealPlan_hopLe_ghiThe() {
		planUser();
		AssistantTools.MealPlanResult r = tools.proposeMealPlan(today(codeOf(planFood()), null, null));

		assertThat(r.error()).isNull();
		assertThat(r.facts()).contains("2.400");
		assertThat(toolCallLog.card().kind()).isEqualTo(CardResponse.MEAL_PLAN);
		assertThat(toolCallLog.contextText()).contains("2.400");
		toolCallLog.clear();
	}

	@Test
	void proposeMealPlan_loi_khongThe() {
		planUser();
		AssistantTools.MealPlanResult r = tools.proposeMealPlan(today(UUID.randomUUID().toString(), null, null));

		assertThat(r.error()).isNotBlank();
		assertThat(toolCallLog.card()).isNull();
		toolCallLog.clear();
	}

	@Test
	void proposeMealPlan_goiTenKhongSo_1Phan() {
		planUser();
		toolCallLog.setQuestion("thêm cơm gà vào bữa trưa nay");
		tools.proposeMealPlan(today(codeOf(planFood()), true, null));

		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).singleElement()
				.satisfies(l -> assertThat(l.servings()).isEqualByComparingTo("1"));
		toolCallLog.clear();
	}

	/** Kiểm UI 12-29: mô hình đánh dấu mọi món nó tự chọn là gọi tên, khẩu phần kẹt ở 1. Code xét theo câu hỏi. */
	@Test
	void proposeMealPlan_monTuChon_danhDauGoiTen_vanTinhKhauPhan() {
		planUser();
		toolCallLog.setQuestion("lên bữa trưa hôm nay cho mình");
		tools.proposeMealPlan(today(codeOf(planFood()), true, 1.0));

		// Bị coi là gọi tên thì khẩu phần cố định và code không ghép thêm món nào.
		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).hasSizeGreaterThan(1);
		toolCallLog.clear();
	}

	@Test
	void proposeMealPlan_soCoTrongCau_giuSo() {
		planUser();
		toolCallLog.setQuestion("thêm 2 quả trứng vào bữa trưa");
		tools.proposeMealPlan(today(codeOf(planFood()), true, 2.0));

		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).singleElement()
				.satisfies(l -> assertThat(l.servings()).isEqualByComparingTo("2"));
		toolCallLog.clear();
	}

	/** Review Focus: xin 10 ngày thì cắt còn 7 và ghi note để câu "tối đa 7 ngày" qua được NumberGuard. */
	@Test
	void mealPlanContext_qua7Ngay_ghiNote() {
		planUser();
		AssistantTools.MealPlanContextResult r = tools.mealPlanContext(LocalDate.now().toString(),
				LocalDate.now().plusDays(9).toString());

		assertThat(r.days()).hasSize(7);
		assertThat(toolCallLog.contextText()).contains("tối đa 7 ngày");
		toolCallLog.clear();
	}

	/** Kiểm 12-29: cả tuần chờ 45 s vì mô hình chép id 36 ký tự cho mỗi món. Mô hình chỉ thấy mã ngắn. */
	@Test
	void mealPlanContext_maNgan_khongLoId_vaDeXuatDuoc() {
		planUser();
		Food f = planFood();
		AssistantTools.MealPlanContextResult r = tools.mealPlanContext(null, null);

		String code = r.foods().stream().filter(l -> l.nameVi().equals(f.getNameVi())).findFirst().orElseThrow().code();
		assertThat(code).matches("M\\d+");
		assertThat(r.toString()).doesNotContain(f.getId().toString());
		assertThat(tools.proposeMealPlan(today(code, null, null)).error()).isNull();
		toolCallLog.clear();
	}

	private List<AssistantTools.PlanDay> tomorrowAt(String meal, String code) {
		return List.of(new AssistantTools.PlanDay(LocalDate.now().plusDays(1).toString(), List.of(
				new AssistantTools.PlanMeal(meal, List.of(new AssistantTools.PlanFood(code, null, null)))), null));
	}

	/** Eval 12-30 M05: "sáng mai ăn gì" mà mô hình lên cả ngày. */
	@Test
	void proposeMealPlan_hoiMotBua_guiBuaKhac_loi() {
		planUser();
		toolCallLog.setQuestion("Sáng mai ăn gì cho đủ đạm?");
		String error = tools.proposeMealPlan(tomorrowAt("LUNCH", codeOf(planFood()))).error();

		assertThat(error).contains("BREAKFAST");
		toolCallLog.clear();
	}

	@Test
	void proposeMealPlan_hoiMotBua_dungBua_duoc() {
		planUser();
		toolCallLog.setQuestion("Sáng mai ăn gì cho đủ đạm?");

		assertThat(tools.proposeMealPlan(tomorrowAt("BREAKFAST", codeOf(planFood()))).error()).isNull();
		toolCallLog.clear();
	}

	/** "tối đa" không phải bữa tối. */
	@Test
	void proposeMealPlan_toiDa_khongPhaiBuaToi() {
		planUser();
		toolCallLog.setQuestion("lên thực đơn ngày mai, mỗi bữa tối đa hai món");

		assertThat(String.valueOf(tools.proposeMealPlan(tomorrowAt("LUNCH", codeOf(planFood()))).error()))
				.doesNotContain("chỉ hỏi bữa");
		toolCallLog.clear();
	}

	// ── Người dùng 12-31: "lên plan dinh dưỡng cả tuần cho tôi" ra thẻ một ngày, 810 trên 3.020 calo ──

	/** Ba bữa chính cùng một món: đủ mức ăn để qua luật "lên cả ngày phải gần đủ mức ăn". */
	private static AssistantTools.PlanDay fullDay(LocalDate date, String code) {
		return new AssistantTools.PlanDay(date.toString(), java.util.stream.Stream.of("BREAKFAST", "LUNCH", "DINNER")
				.map(m -> new AssistantTools.PlanMeal(m, List.of(new AssistantTools.PlanFood(code, null, null)))).toList(),
				null);
	}

	@Test
	void mealPlanContext_xinCaTuan_du7Ngay() {
		planUser();
		toolCallLog.setQuestion("lên plan dinh dưỡng cả tuần cho tôi");

		assertThat(tools.mealPlanContext(null, null).days()).hasSize(7);
		toolCallLog.clear();
	}

	/** "thứ Ba tuần này" là một ngày, không phải cả tuần. */
	@Test
	void mealPlanContext_thuBaTuanNay_motNgay() {
		planUser();
		toolCallLog.setQuestion("đổi bữa tối thứ Ba tuần này thành phở");

		assertThat(tools.mealPlanContext(LocalDate.now().toString(), null).days()).hasSize(1);
		toolCallLog.clear();
	}

	/** Eval 12-31: dặn không tự chọn đồ ngọt mà mô hình vẫn chọn rồi bỏ cuộc. Đồ ngọt chỉ có khi câu gọi tên. */
	@Test
	void mealPlanContext_doNgot_chiCoKhiCauGoiTen() {
		planUser();
		Food tea = foods.save(new Food("Trà sữa thử " + UUID.randomUUID(), "1 ly", new BigDecimal("300"),
				new BigDecimal("2"), new BigDecimal("50"), new BigDecimal("10"), "https://nguon.test", "SWEET"));

		toolCallLog.setQuestion("lên thực đơn hôm nay cho mình");
		assertThat(tools.mealPlanContext(null, null).foods()).extracting(AssistantTools.PlanFoodLine::nameVi)
				.doesNotContain(tea.getNameVi());

		toolCallLog.setQuestion("thêm trà sữa vào bữa phụ hôm nay");
		assertThat(tools.mealPlanContext(null, null).foods()).extracting(AssistantTools.PlanFoodLine::nameVi)
				.contains(tea.getNameVi());
		toolCallLog.clear();
	}

	@Test
	void proposeMealPlan_xinCaTuan_thieuNgay_loi_guiTiepPhanThieu_du7Ngay() {
		planUser();
		toolCallLog.setQuestion("lên thực đơn cả tuần cho mình");
		String a = codeOf(planFood());
		String b = codeOf(planFood());
		LocalDate today = LocalDate.now();

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(
				java.util.stream.IntStream.range(0, 4).mapToObj(i -> fullDay(today.plusDays(i), a)).toList());

		// Eval 12-31 vòng 6: chỉ nêu khoảng ngày thì mô hình gửi lại y nguyên 4 ngày tới lúc dừng; nêu từng ngày thiếu.
		assertThat(r.error()).contains("7 ngày")
				.contains("còn thiếu ngày " + today.plusDays(4) + ", " + today.plusDays(5) + ", " + today.plusDays(6));
		assertThat(toolCallLog.card()).isNull();

		AssistantTools.MealPlanResult r2 = tools.proposeMealPlan(
				java.util.stream.IntStream.range(4, 7).mapToObj(i -> fullDay(today.plusDays(i), b)).toList());

		assertThat(r2.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days()).hasSize(7);
		toolCallLog.clear();
	}

	/** Mô hình chỉ gửi bữa trưa khi người dùng xin cả ngày: code ghép các bữa còn lại, không trả lỗi. */
	@Test
	void proposeMealPlan_lenCaNgay_chiCoBuaTrua_codeGhepBuaConLai() {
		planUser();
		toolCallLog.setQuestion("lên thực đơn hôm nay cho mình");

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(today(codeOf(planFood()), null, null));

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).extracting(l -> l.meal())
				.contains("BREAKFAST", "LUNCH", "DINNER");
		toolCallLog.clear();
	}

	/** Soát code 01-01: "bỏ ... trong tuần này" mà code ghép thêm bữa sáng, bữa phụ cho cả 7 ngày. */
	@Test
	void proposeMealPlan_chiBoDong_cauNoiTuan_khongGhepThem() {
		UUID userId = planUser();
		LocalDate today = LocalDate.now();
		List<AssistantTools.PlanDay> drops = new java.util.ArrayList<>();
		List<UUID> lines = java.util.stream.IntStream.range(0, 7).mapToObj(i -> mealService
				.add(userId, today.plusDays(i), List.of(new com.fitness.nutrition.dto.MealAddRequest.ItemRequest("LUNCH",
						planFood().getId(), BigDecimal.ONE, false)))
				.get(0).id()).toList();
		toolCallLog.setQuestion("bỏ món cơm gà trong tuần này đi");
		var days = tools.mealPlanContext(today.toString(), today.plusDays(6).toString()).days();
		for (int i = 0; i < 7; i++) {
			drops.add(new AssistantTools.PlanDay(today.plusDays(i).toString(), List.of(),
					List.of(days.get(i).entries().get(0).code())));
		}

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(drops);

		assertThat(lines).hasSize(7);
		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days()).allSatisfy(d -> assertThat(d.added()).isEmpty());
		toolCallLog.clear();
	}

	/**
	 * Thử mô hình thật 01-01: "đổi bữa trưa ngày mai sang phở gà" trên thẻ tuần thì mô hình phải chép lại 90 món, 2 trên 3
	 * lần thẻ không đổi đúng. edit true: mô hình chỉ gửi bữa đổi, app giữ phần còn lại của thẻ.
	 */
	@Test
	void proposeMealPlan_suaThe_chiGuiBuaDoi_giuPhanConLai() {
		UUID userId = planUser();
		String today = LocalDate.now().toString();
		String tomorrow = LocalDate.now().plusDays(1).toString();
		Food first = planFood();
		Food other = planFood();
		Food second = planFood();
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(first)), day(tomorrow, "LUNCH", codeOf(other))));
		List<UUID> before = toolCallLog.card().mealPlan().days().get(0).added().stream().map(l -> l.foodId()).toList();
		toolCallLog.setThreadId(savePendingCard(userId));
		toolCallLog.setQuestion("đổi bữa trưa ngày mai sang món khác");

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(day(tomorrow, "LUNCH", codeOf(second))), true);

		assertThat(r.error()).isNull();
		var days = toolCallLog.card().mealPlan().days();
		assertThat(days).extracting(d -> d.date().toString()).containsExactly(today, tomorrow);
		assertThat(days.get(0).added()).extracting(l -> l.foodId()).containsExactlyInAnyOrderElementsOf(before);
		assertThat(days.get(1).added()).extracting(l -> l.foodId()).contains(second.getId()).doesNotContain(other.getId());
		toolCallLog.clear();
	}

	/** Log thử mô hình thật 01-01: sửa một bữa mà gửi kèm các bữa rỗng của ngày khác, cả thẻ bị ghép lại. */
	@Test
	void merge_buaRong_khongDeBuaDangCo() {
		var old = List.of(day("2027-01-01", "LUNCH", "M1"));
		var sent = List.of(new AssistantTools.PlanDay("2027-01-01",
				List.of(new AssistantTools.PlanMeal("LUNCH", List.of())), null));

		assertThat(AssistantTools.merge(old, sent).get(0).meals()).isEqualTo(old.get(0).meals());
	}

	/** Không phải sửa thẻ, hay ngày ngoài thẻ: chỉ lên đúng cái được gửi. */
	@Test
	void proposeMealPlan_khongSuaThe_hayNgayNgoaiThe_khongGhepTheCu() {
		UUID userId = planUser();
		String today = LocalDate.now().toString();
		String later = LocalDate.now().plusDays(5).toString();
		Food food = planFood();
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(food))));
		UUID thread = savePendingCard(userId);
		toolCallLog.setThreadId(thread);

		tools.proposeMealPlan(List.of(day(later, "LUNCH", codeOf(food))), true);

		assertThat(toolCallLog.card().mealPlan().days()).extracting(d -> d.date().toString()).containsExactly(later);
		toolCallLog.clear();
	}

	/** Soát vòng 2: sửa bữa trưa mà bữa khác mất món người dùng gọi tên hay đổi khẩu phần. */
	@Test
	void proposeMealPlan_suaThe_buaKhongDoiGiuNguyenMonVaKhauPhan() {
		UUID userId = planUser();
		String today = LocalDate.now().toString();
		Food snack = foods.save(new Food("Bánh thử " + UUID.randomUUID(), "1 cái", new BigDecimal("300"),
				new BigDecimal("12"), new BigDecimal("40"), new BigDecimal("10"), "https://nguon.test"));
		toolCallLog.setQuestion("cho mình 2 " + snack.getNameVi());
		tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(today, List.of(
				new AssistantTools.PlanMeal("SNACK",
						List.of(new AssistantTools.PlanFood(codeOf(snack), true, 2.0))),
				new AssistantTools.PlanMeal("LUNCH",
						List.of(new AssistantTools.PlanFood(codeOf(planFood()), null, null)))), List.of())));
		var before = inMeal("SNACK");
		toolCallLog.setThreadId(savePendingCard(userId));
		toolCallLog.setQuestion("đổi bữa trưa sang món khác");

		var r = tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(planFood()))), true);

		assertThat(r.error()).isNull();
		assertThat(inMeal("SNACK")).isNotEmpty().isEqualTo(before);
		toolCallLog.clear();
	}

	/** Soát vòng 2: thẻ lên hôm trước còn ngày đã qua thì lần sửa nào cũng lỗi "ngoài khoảng". */
	@Test
	void proposeMealPlan_suaTheCoNgayDaQua_boNgayDo() {
		UUID userId = planUser();
		String today = LocalDate.now().toString();
		String tomorrow = LocalDate.now().plusDays(1).toString();
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(planFood())), day(tomorrow, "LUNCH", codeOf(planFood()))));
		UUID thread = savePendingCard(userId);
		jdbc.update("UPDATE assistant_messages SET cards = replace(cards::text, ?, ?)::jsonb WHERE thread_id = ?", today,
				LocalDate.now().minusDays(1).toString(), thread);
		toolCallLog.setThreadId(thread);

		var r = tools.proposeMealPlan(List.of(day(tomorrow, "LUNCH", codeOf(planFood()))), true);

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days()).extracting(d -> d.date().toString()).containsExactly(tomorrow);
		toolCallLog.clear();
	}

	/** Soát vòng 2: mô hình quên edit thì các bữa còn lại của ngày trên thẻ mất mà không báo. */
	@Test
	void proposeMealPlan_quenEdit_buaBiThieuVanDuocGhep() {
		UUID userId = planUser();
		String today = LocalDate.now().toString();
		toolCallLog.setQuestion("lên thực đơn hôm nay");
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(planFood()))));
		assertThat(inMeal("DINNER")).isNotEmpty();
		toolCallLog.setThreadId(savePendingCard(userId));
		toolCallLog.setQuestion("đổi món khác đi");

		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(planFood()))));

		assertThat(inMeal("DINNER")).isNotEmpty();
		toolCallLog.clear();
	}

	/** Soát vòng 2: sửa thẻ chỉ có một bữa, câu có chữ "tuần", thì bị ghép thành cả ngày. */
	@Test
	void proposeMealPlan_suaThe_cauCoChuTuan_khongGhepThemBua() {
		UUID userId = planUser();
		List<String> week = java.util.stream.IntStream.range(0, 7)
				.mapToObj(i -> LocalDate.now().plusDays(i).toString()).toList();
		List<Food> dishes = java.util.stream.IntStream.range(0, 2).mapToObj(i -> planFood()).toList();
		toolCallLog.setQuestion("lên bữa trưa cả tuần");
		tools.proposeMealPlan(week.stream()
				.map(d -> day(d, "LUNCH", codeOf(dishes.get(week.indexOf(d) % 2)))).toList());
		toolCallLog.setThreadId(savePendingCard(userId));
		toolCallLog.setQuestion("đổi món trong tuần này giúp mình");

		var r = tools.proposeMealPlan(List.of(day(week.get(0), "LUNCH", codeOf(planFood()))), true);

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days()).hasSize(7)
				.allSatisfy(d -> assertThat(d.added()).allMatch(l -> l.meal().equals("LUNCH")));
		toolCallLog.clear();
	}

	/** Log thử mô hình thật 01-01: "bỏ hết bữa phụ ngày mai" gửi clear mà quên edit, app ghép lại đúng bữa đó. */
	@Test
	void proposeMealPlan_clearKhongKemEdit_vanBoDungBua() {
		UUID userId = planUser();
		String today = LocalDate.now().toString();
		toolCallLog.setQuestion("lên thực đơn hôm nay");
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(planFood()))));
		var lunch = inMeal("LUNCH");
		assertThat(inMeal("DINNER")).isNotEmpty();
		toolCallLog.setThreadId(savePendingCard(userId));
		toolCallLog.setQuestion("bỏ hết bữa tối hôm nay đi");

		var r = tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(today,
				List.of(new AssistantTools.PlanMeal("DINNER", null, true)), null)));

		assertThat(r.error()).isNull();
		assertThat(inMeal("DINNER")).isEmpty();
		assertThat(inMeal("LUNCH")).isEqualTo(lunch);
		toolCallLog.clear();
	}

	private List<String> inMeal(String meal) {
		return toolCallLog.card().mealPlan().days().get(0).added().stream().filter(l -> l.meal().equals(meal))
				.map(l -> l.foodId() + " x" + l.servings().stripTrailingZeros().toPlainString()).toList();
	}

	/** "Bỏ trà sữa đi" khi bữa phụ chỉ có trà sữa: cần cách nói bỏ hết món của bữa. */
	@Test
	void merge_clear_boCaBua() {
		var old = List.of(day("2027-01-01", "SNACK", "M1"));
		var sent = List.of(new AssistantTools.PlanDay("2027-01-01",
				List.of(new AssistantTools.PlanMeal("SNACK", List.of(), true)), null));

		assertThat(AssistantTools.merge(old, sent).get(0).meals()).isEmpty();
	}

	/** Món người dùng vừa bỏ khỏi thẻ chờ thì code không ghép lại vào đúng bữa đó. */
	@Test
	void proposeMealPlan_boMonCuaTheCho_khongGhepLai() {
		UUID userId = planUser();
		String today = LocalDate.now().toString();
		Food rice = planFood();
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(rice))));
		List<UUID> others = toolCallLog.card().mealPlan().days().get(0).added().stream().map(l -> l.foodId())
				.filter(id -> !id.equals(rice.getId())).toList();
		toolCallLog.setThreadId(savePendingCard(userId));

		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(rice))));

		assertThat(others).isNotEmpty();
		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).extracting(l -> l.foodId())
				.contains(rice.getId()).doesNotContainAnyElementsOf(others);
		toolCallLog.clear();
	}

	// ── Soát code 12-31 ──

	/** Món có sẵn trong danh sách (seed V26), mã như mô hình thấy. */
	private String seedCode(String nameVi) {
		return tools.mealPlanContext(null, null).foods().stream().filter(l -> l.nameVi().equals(nameVi)).findFirst()
				.orElseThrow().code();
	}

	/** Lượt 1 "sáng mai ăn gì" ra thẻ một bữa; lượt 2 "đổi món khác" sửa thẻ đó, không bị ép lên cả ngày. */
	@Test
	void proposeMealPlan_suaTheChoMotBua_khongEpCaNgay() {
		UUID userId = planUser();
		toolCallLog.setThreadId(pendingCard(userId));
		toolCallLog.setQuestion("đổi món khác giúp mình");

		assertThat(tools.proposeMealPlan(today(codeOf(planFood()), null, null)).error()).isNull();
		toolCallLog.clear();
	}

	/** Bữa sáng đã ghi ít calo: code không chỉnh được bữa đó, đủ ba bữa chính rồi thì không bắt mô hình bù mãi. */
	@Test
	void proposeMealPlan_buaDaGhiItCalo_duBaBua_duoc() {
		UUID userId = planUser();
		Food egg = foods.save(new Food("Trứng thử " + UUID.randomUUID(), "1 quả", new BigDecimal("70"),
				new BigDecimal("6"), new BigDecimal("1"), new BigDecimal("5"), "https://nguon.test", "SIDE"));
		mealService.add(userId, LocalDate.now(), List.of(new com.fitness.nutrition.dto.MealAddRequest.ItemRequest(
				"BREAKFAST", egg.getId(), BigDecimal.ONE, false)));
		toolCallLog.setQuestion("lên thực đơn hôm nay cho mình");
		String code = codeOf(planFood());

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(
				LocalDate.now().toString(), List.of(
						new AssistantTools.PlanMeal("LUNCH", List.of(new AssistantTools.PlanFood(code, null, null))),
						new AssistantTools.PlanMeal("DINNER", List.of(new AssistantTools.PlanFood(code, null, null)))),
				null)));

		assertThat(r.error()).isNull();
		toolCallLog.clear();
	}

	/** Gõ không dấu hay tên rút gọn ("coca") vẫn là gọi tên đồ ngọt. */
	@Test
	void mealPlanContext_doNgot_goiTenKhongDauHayRutGon_coMat() {
		planUser();
		toolCallLog.setQuestion("them tra sua vao bua phu hom nay");
		assertThat(tools.mealPlanContext(null, null).foods()).extracting(AssistantTools.PlanFoodLine::nameVi)
				.contains("Trà sữa trân châu");

		toolCallLog.setQuestion("thêm 1 lon coca vào bữa phụ hôm nay");
		assertThat(tools.mealPlanContext(null, null).foods()).extracting(AssistantTools.PlanFoodLine::nameVi)
				.contains("Coca-Cola");
		toolCallLog.clear();
	}

	/** "thêm 1 quả trứng": số 1 và chữ đầu tên món có trong câu là món gọi tên, giữ 1 phần, không bắt lên cả ngày. */
	@Test
	void proposeMealPlan_them1QuaTrung_giuMotPhan() {
		planUser();
		toolCallLog.setQuestion("thêm 1 quả trứng vào thực đơn hôm nay");

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(today(seedCode("Trứng gà luộc"), true, 1.0));

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).singleElement()
				.satisfies(l -> assertThat(l.servings()).isEqualByComparingTo("1"));
		toolCallLog.clear();
	}

	/** Số 1 có trong câu mà tên món không có thì không phải món gọi tên: "cho 1 người" không khoá khẩu phần. */
	@Test
	void proposeMealPlan_so1KhongKemTenMon_vanLaMonTuChon() {
		planUser();
		toolCallLog.setQuestion("lên thực đơn hôm nay cho 1 người");

		assertThat(tools.proposeMealPlan(today(codeOf(planFood()), true, 1.0)).error()).isNull();

		// Món tự chọn nên code xét là xin cả ngày và ghép đủ bữa.
		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).extracting(l -> l.meal())
				.contains("BREAKFAST", "LUNCH", "DINNER");
		toolCallLog.clear();
	}

	/** Lượt 1 gọi tên trà sữa; lượt 2 sửa bữa khác, mô hình gửi lại cả thẻ: trà sữa người dùng đã xin vẫn giữ. */
	@Test
	void proposeMealPlan_doNgotTrongTheCho_suaLuotSau_giu() {
		UUID userId = planUser();
		toolCallLog.setQuestion("thêm trà sữa vào bữa phụ hôm nay");
		String tea = seedCode("Trà sữa trân châu");
		String date = LocalDate.now().toString();
		tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(date, List.of(new AssistantTools.PlanMeal("SNACK",
				List.of(new AssistantTools.PlanFood(tea, true, null)))), null)));
		UUID thread = threads.save(new com.fitness.assistant.entity.AssistantThread(UUID.randomUUID(), userId, "thực đơn"))
				.getId();
		com.fitness.assistant.entity.AssistantMessage m = new com.fitness.assistant.entity.AssistantMessage(userId, thread,
				"ASSISTANT", "Mình đã lên thực đơn.");
		m.setCards(cards.keyOf(toolCallLog.card(), null));
		messages.save(m);
		toolCallLog.clear();

		toolCallLog.setThreadId(thread);
		toolCallLog.setQuestion("đổi bữa trưa sang cơm gà");
		// Thẻ chờ như mô hình thấy: "SNACK M5 Trà sữa trân châu".
		String teaAgain = tools.mealPlanContext(null, null).pending().get(0).foods().stream()
				.filter(l -> l.endsWith("Trà sữa trân châu")).findFirst().orElseThrow().split(" ")[1];
		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(date, List.of(
				new AssistantTools.PlanMeal("SNACK", List.of(new AssistantTools.PlanFood(teaAgain, null, null))),
				new AssistantTools.PlanMeal("LUNCH", List.of(new AssistantTools.PlanFood(codeOf(planFood()), null, null)))),
				null)));

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days().get(0).added())
				.anySatisfy(l -> assertThat(l.nameVi()).isEqualTo("Trà sữa trân châu"));
		toolCallLog.clear();
	}

	/** Thẻ chờ có trà sữa × 1; lượt sau "cho mình 2 ly trà sữa": số mới của câu này thắng khẩu phần trên thẻ chờ. */
	@Test
	void proposeMealPlan_doNgotTrongTheCho_noiSoMoi_theoSoMoi() {
		UUID userId = planUser();
		toolCallLog.setQuestion("thêm trà sữa vào bữa phụ hôm nay");
		String date = LocalDate.now().toString();
		tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(date, List.of(new AssistantTools.PlanMeal("SNACK",
				List.of(new AssistantTools.PlanFood(seedCode("Trà sữa trân châu"), true, null)))), null)));
		UUID thread = threads.save(new com.fitness.assistant.entity.AssistantThread(UUID.randomUUID(), userId, "thực đơn"))
				.getId();
		com.fitness.assistant.entity.AssistantMessage m = new com.fitness.assistant.entity.AssistantMessage(userId, thread,
				"ASSISTANT", "Mình đã lên thực đơn.");
		m.setCards(cards.keyOf(toolCallLog.card(), null));
		messages.save(m);
		toolCallLog.clear();

		toolCallLog.setThreadId(thread);
		toolCallLog.setQuestion("cho mình 2 ly trà sữa luôn");
		String tea = tools.mealPlanContext(null, null).pending().get(0).foods().stream()
				.filter(l -> l.endsWith("Trà sữa trân châu")).findFirst().orElseThrow().split(" ")[1];
		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(date, List.of(
				new AssistantTools.PlanMeal("SNACK", List.of(new AssistantTools.PlanFood(tea, true, 2.0)))), null)));

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).singleElement()
				.satisfies(l -> assertThat(l.servings()).isEqualByComparingTo("2"));
		toolCallLog.clear();
	}

	/** Thẻ chờ chỉ có bữa trưa; "lên luôn cả ngày hôm nay đi", mô hình thêm bữa sáng mà bỏ bữa tối: code ghép bữa tối. */
	@Test
	void proposeMealPlan_moTheChoThanhCaNgay_codeGhepBuaThieu() {
		UUID userId = planUser();
		toolCallLog.setThreadId(pendingCard(userId));
		toolCallLog.setQuestion("lên luôn cả ngày hôm nay đi");
		String code = codeOf(planFood());

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(
				LocalDate.now().toString(), List.of(
						new AssistantTools.PlanMeal("BREAKFAST", List.of(new AssistantTools.PlanFood(code, null, null))),
						new AssistantTools.PlanMeal("LUNCH", List.of(new AssistantTools.PlanFood(code, null, null)))),
				null)));

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days().get(0).added()).extracting(l -> l.meal()).contains("DINNER");
		toolCallLog.clear();
	}

	/** "từ mai ... cả tuần": chữ "mai" chỉ ngày bắt đầu, "cả tuần" vẫn là 7 ngày. */
	@Test
	void mealPlanContext_tuMaiCaTuan_du7Ngay() {
		planUser();
		toolCallLog.setQuestion("từ mai lên thực đơn cả tuần cho mình");

		assertThat(tools.mealPlanContext(LocalDate.now().plusDays(1).toString(), null).days()).hasSize(7);
		toolCallLog.clear();
	}

	/** Xin cả tuần mà mô hình để trống vài ngày: code ghép món cho các ngày đó. */
	@Test
	void proposeMealPlan_caTuan_coNgayTrong_codeGhep() {
		planUser();
		toolCallLog.setQuestion("lên thực đơn cả tuần cho mình");
		List<String> codes = java.util.stream.IntStream.range(0, 4).mapToObj(i -> codeOf(planFood())).toList();
		LocalDate today = LocalDate.now();
		List<AssistantTools.PlanDay> days = new java.util.ArrayList<>();
		for (int i = 0; i < 7; i++) {
			days.add(i < 4 ? fullDay(today.plusDays(i), codes.get(i))
					: new AssistantTools.PlanDay(today.plusDays(i).toString(), List.of(), null));
		}

		assertThat(tools.proposeMealPlan(days).error()).isNull();

		assertThat(toolCallLog.card().mealPlan().days()).hasSize(7).allSatisfy(d -> assertThat(d.added()).isNotEmpty());
		toolCallLog.clear();
	}

	/** "lên bữa sáng cho cả tuần": câu lỗi thiếu ngày chỉ đòi bữa sáng, không đòi mọi bữa (checkAskedMeals chặn). */
	@Test
	void proposeMealPlan_buaSangCaTuan_thieuNgay_chiDoiBuaSang() {
		planUser();
		toolCallLog.setQuestion("lên bữa sáng cho cả tuần");
		String code = codeOf(planFood());

		String error = tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(LocalDate.now().toString(), List.of(
				new AssistantTools.PlanMeal("BREAKFAST", List.of(new AssistantTools.PlanFood(code, null, null)))), null)))
				.error();

		assertThat(error).contains("7 ngày").contains("BREAKFAST").doesNotContain("các bữa trong meals");
		toolCallLog.clear();
	}

	/** "thêm cơm gà vào thực đơn hôm nay": chỉ món gọi tên thì không bắt lên đủ cả ngày. */
	@Test
	void proposeMealPlan_chiMonGoiTen_khongXetCaNgay() {
		planUser();
		toolCallLog.setQuestion("thêm cơm gà vào thực đơn hôm nay");

		assertThat(tools.proposeMealPlan(today(codeOf(planFood()), true, null)).error()).isNull();
		toolCallLog.clear();
	}

	/** Đang sửa thẻ chờ ("đổi bữa tối") thì mô hình gửi lại cả thẻ, mọi bữa. */
	@Test
	void proposeMealPlan_hoiMotBua_dangSuaThe_duoc() {
		UUID userId = planUser();
		toolCallLog.setThreadId(pendingCard(userId));
		toolCallLog.setQuestion("đổi bữa tối mai thành phở");

		assertThat(tools.proposeMealPlan(tomorrowAt("LUNCH", codeOf(planFood()))).error()).isNull();
		toolCallLog.clear();
	}

	/** Eval 12-30 vòng 5: mô hình gửi lại hơn 40 lần trong một lượt, chờ 240 giây rồi vẫn bỏ cuộc. */
	@Test
	void proposeMealPlan_thuQuaNhieuLan_dung() {
		planUser();
		String code = codeOf(planFood());
		// Eval 12-31 vòng 4: một lượt mô hình gửi 2-3 bản sửa cùng lúc, 4 lần thì hết lượt khi chỉ còn thiếu một bữa.
		for (int i = 0; i < 8; i++) {
			assertThat(tools.proposeMealPlan(today("M9999", null, null)).error()).doesNotContain("Dừng");
		}

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(today(code, null, null));

		assertThat(r.error()).contains("Dừng");
		assertThat(toolCallLog.card()).isNull();
		toolCallLog.clear();
	}

	/** Eval 12-30 vòng 8: dựng thẻ 5 ngày xong mô hình gửi thêm một ngày, thẻ bị đè còn một ngày. */
	@Test
	void proposeMealPlan_daCoThe_khongDe() {
		planUser();
		String code = codeOf(planFood());
		String other = codeOf(planFood());
		assertThat(tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(LocalDate.now().toString(), List.of(
				new AssistantTools.PlanMeal("LUNCH", List.of(new AssistantTools.PlanFood(code, null, null)))), null),
				new AssistantTools.PlanDay(LocalDate.now().plusDays(1).toString(), List.of(
						new AssistantTools.PlanMeal("LUNCH", List.of(new AssistantTools.PlanFood(other, null, null)))),
						null))).error()).isNull();

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(today(code, null, null));

		assertThat(r.error()).contains("đã dựng");
		assertThat(toolCallLog.card().mealPlan().days()).hasSize(2);
		toolCallLog.clear();
	}

	/** Eval 12-30 vòng 8 và 11: sau lỗi "bữa quá ít" mô hình chỉ gửi lại bữa sửa, thẻ còn một ngày. Code ghép. */
	@Test
	void proposeMealPlan_sauLoiGuiPhanSua_ghepVoiLanTruoc() {
		planUser();
		String rice = codeOf(planFood());
		String other = codeOf(planFood());
		String juice = sweetCode();
		String d1 = LocalDate.now().toString();
		String d2 = LocalDate.now().plusDays(1).toString();
		assertThat(tools.proposeMealPlan(List.of(day(d1, "LUNCH", rice), day(d2, "LUNCH", juice))).error())
				.contains("đồ ngọt");

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(day(d2, "LUNCH", other)));

		assertThat(r.error()).isNull();
		assertThat(toolCallLog.card().mealPlan().days()).hasSize(2);
		toolCallLog.clear();
	}

	/** Eval 12-31: nhận lỗi rồi gửi lại y nguyên tới lúc hết giờ. Lần gửi y hệt lần trước thì nói thẳng. */
	@Test
	void proposeMealPlan_guiLaiYNguyen_baoRo() {
		planUser();
		String juice = sweetCode();
		List<AssistantTools.PlanDay> same = List.of(day(LocalDate.now().toString(), "LUNCH", juice));
		String first = tools.proposeMealPlan(same).error();

		String second = tools.proposeMealPlan(same).error();

		assertThat(first).doesNotContain("y hệt");
		assertThat(second).startsWith("Lần này gửi y hệt lần trước").contains("đồ ngọt");
		toolCallLog.clear();
	}

	/** Soát 12-31: lỗi không ghép (mã sai, món dính Không ăn) mà gửi lại y nguyên cũng phải bị nói thẳng. */
	@Test
	void proposeMealPlan_guiLaiYNguyen_sauLoiKhongGhep_baoRo() {
		planUser();
		List<AssistantTools.PlanDay> same = List.of(day(LocalDate.now().toString(), "LUNCH", "M999"));
		tools.proposeMealPlan(same);

		assertThat(tools.proposeMealPlan(same).error()).startsWith("Lần này gửi y hệt lần trước");
		toolCallLog.clear();
	}

	/** Lỗi khác (mã sai, bữa chưa bật) thì không ghép: ghép là kéo lại đúng chỗ sai, mô hình sửa mãi không được. */
	@Test
	void proposeMealPlan_loiKhac_khongGhep() {
		planUser();
		String rice = codeOf(planFood());
		String d1 = LocalDate.now().toString();
		String d2 = LocalDate.now().plusDays(1).toString();
		assertThat(tools.proposeMealPlan(List.of(day(d1, "LUNCH", "M999"), day(d2, "LUNCH", rice))).error()).isNotNull();

		assertThat(tools.proposeMealPlan(List.of(day(d2, "LUNCH", rice))).error()).isNull();

		assertThat(toolCallLog.card().mealPlan().days()).hasSize(1);
		toolCallLog.clear();
	}

	private static AssistantTools.PlanDay day(String date, String meal, String... codes) {
		return new AssistantTools.PlanDay(date, List.of(new AssistantTools.PlanMeal(meal,
				java.util.Arrays.stream(codes).map(c -> new AssistantTools.PlanFood(c, null, null)).toList())), null);
	}

	/** Câu lỗi của nutrition nêu id: đổi về mã, không thì mô hình thấy một id chưa từng được đưa. */
	@Test
	void proposeMealPlan_loiNeuId_doiVeMa() {
		UUID userId = planUser();
		LocalDate tomorrow = LocalDate.now().plusDays(1);
		UUID entry = mealService.add(userId, tomorrow, List.of(new com.fitness.nutrition.dto.MealAddRequest.ItemRequest(
				"LUNCH", planFood().getId(), BigDecimal.ONE, false))).get(0).id();
		String code = tools.mealPlanContext(LocalDate.now().toString(), tomorrow.toString()).days().get(1).entries()
				.get(0).code();

		String error = tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(LocalDate.now().toString(), null,
				List.of(code)))).error();

		assertThat(error).contains(code).doesNotContain(entry.toString());
		toolCallLog.clear();
	}

	/** Eval 12-29 M05: hỏi bữa sáng ở cuộc mới mà mô hình chép thẻ đang chờ của cuộc khác. */
	@Test
	void mealPlanContext_theChoCuocKhac_khongDua() {
		UUID userId = planUser();
		pendingCard(userId);
		toolCallLog.setThreadId(UUID.randomUUID());

		assertThat(tools.mealPlanContext(null, null).pending()).isNull();
		toolCallLog.clear();
	}

	@Test
	void mealPlanContext_theChoCungCuoc_duaGonBangMa() {
		UUID userId = planUser();
		toolCallLog.setThreadId(pendingCard(userId));

		assertThat(tools.mealPlanContext(null, null).pending()).singleElement()
				.satisfies(d -> assertThat(d.foods()).first().asString().matches("LUNCH M\\d+ Cơm gà thử .*"));
		toolCallLog.clear();
	}

	@Test
	void mealPlanContext_khongCoMuc_moiDienHoSo() {
		asUser(newAuthedUser(Role.USER).userId());
		AssistantTools.MealPlanContextResult r = tools.mealPlanContext(null, null);

		assertThat(r.foods()).isNull();
		assertThat(r.instruction()).contains("Hồ sơ");
		toolCallLog.clear();
	}

	@Test
	void updateFoodPreference_ghiKhongAn() {
		UUID userId = planUser();
		AssistantTools.PreferenceResult r = tools.updateFoodPreference("Thịt heo", "AVOID", null);

		assertThat(r.avoid()).containsExactly("Thịt heo");
		assertThat(nutritionSettings.get(userId).avoid()).containsExactly("Thịt heo");
		toolCallLog.clear();
	}

	/** Kiểm UI 12-29: nói "tôi không ăn thịt heo" khi đang có thẻ chờ đồng ý thì trợ lý phải lên lại thẻ. */
	@Test
	void updateFoodPreference_dangCoTheCho_nhacLenLai() {
		UUID userId = planUser();
		Food pork = foods.save(new Food("Bánh mì thử " + UUID.randomUUID(), "1 ổ", new BigDecimal("380"),
				new BigDecimal("18"), new BigDecimal("45"), new BigDecimal("15"), "https://nguon.test"));
		pork.setIngredients("bột mì, hải sâm");
		foods.save(pork);
		toolCallLog.setThreadId(pendingCard(userId, pork));

		AssistantTools.PreferenceResult r = tools.updateFoodPreference("Hải sâm", "AVOID", null);

		assertThat(r.instruction()).contains("PHẢI gọi tiếp mealPlanContext");
		// Kiểm 12-31: mô hình tự xét món nào có thịt heo thì để lọt Bánh mì thịt, Bánh cuốn, Cơm tấm mà vẫn nói đã đổi.
		// Code xét theo tên và nguyên liệu, đưa đúng các bữa phải thay.
		assertThat(r.pendingFoods()).singleElement().asString().startsWith("bữa LUNCH ngày " + LocalDate.now() + ": M")
				.contains(pork.getNameVi() + " (dính)");
		toolCallLog.clear();
	}

	/** Soát 12-31: chỉ nêu món dính thì mô hình gửi bữa chỉ có món thay, mất các món giữ của bữa đó. Nêu cả bữa kèm mã. */
	@Test
	void updateFoodPreference_dangCoTheCho_neuCaBuaKemMa() {
		UUID userId = planUser();
		Food pork = foods.save(new Food("Bánh mì thử " + UUID.randomUUID(), "1 ổ", new BigDecimal("380"),
				new BigDecimal("18"), new BigDecimal("45"), new BigDecimal("15"), "https://nguon.test"));
		pork.setIngredients("bột mì, hải sâm");
		foods.save(pork);
		Food egg = foods.save(new Food("Trứng luộc thử " + UUID.randomUUID(), "1 quả", new BigDecimal("77"),
				new BigDecimal("6"), BigDecimal.ONE, new BigDecimal("5"), "https://nguon.test", "SIDE"));
		tools.proposeMealPlan(List.of(day(LocalDate.now().toString(), "LUNCH", codeOf(pork), codeOf(egg))));
		toolCallLog.setThreadId(savePendingCard(userId));

		AssistantTools.PreferenceResult r = tools.updateFoodPreference("Hải sâm", "AVOID", null);

		assertThat(r.pendingFoods()).singleElement().asString().contains(pork.getNameVi() + " (dính)")
				.containsPattern("M\\d+ " + java.util.regex.Pattern.quote(egg.getNameVi()))
				.doesNotContain(egg.getNameVi() + " (dính)");
		toolCallLog.clear();
	}

	/**
	 * Eval 12-31 vòng 13: thẻ 7 ngày có món dính thịt heo, mô hình lên lại có 4 ngày, mất 3 ngày của thẻ cũ. Vòng 29-34:
	 * mô hình chép lại cả tuần thì hỏng 10/10 vòng. App giữ sẵn thẻ cũ, mô hình chỉ gửi bữa cần đổi.
	 */
	@Test
	void updateFoodPreference_lenLaiTheCho_chiGuiBuaDoi_giuNgayKhac() {
		UUID userId = planUser();
		Food pork = foods.save(new Food("Bánh mì thử " + UUID.randomUUID(), "1 ổ", new BigDecimal("380"),
				new BigDecimal("18"), new BigDecimal("45"), new BigDecimal("15"), "https://nguon.test"));
		pork.setIngredients("bột mì, hải sâm");
		foods.save(pork);
		Food first = planFood();
		Food second = planFood();
		String today = LocalDate.now().toString();
		String tomorrow = LocalDate.now().plusDays(1).toString();
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(pork)), day(tomorrow, "LUNCH", codeOf(first))));
		List<UUID> before = toolCallLog.card().mealPlan().days().get(1).added().stream().map(l -> l.foodId()).toList();
		toolCallLog.setThreadId(savePendingCard(userId));
		tools.updateFoodPreference("Hải sâm", "AVOID", null);

		// Thẻ cũ không đưa lại trong bối cảnh: có nó thì mô hình chép cả tuần, kèm món dính.
		assertThat(tools.mealPlanContext(null, null).pending()).isNull();

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(second))));

		assertThat(r.error()).isNull();
		var days = toolCallLog.card().mealPlan().days();
		assertThat(days).extracting(d -> d.date().toString()).containsExactly(today, tomorrow);
		assertThat(days.get(0).added()).extracting(l -> l.foodId()).contains(second.getId()).doesNotContain(pork.getId());
		assertThat(days.get(1).added()).extracting(l -> l.foodId()).containsExactlyInAnyOrderElementsOf(before);
		toolCallLog.clear();
	}

	/** Mô hình không gửi bữa có món dính: món dính còn trong bản giữ sẵn, câu lỗi chỉ đúng bữa và món thay. */
	@Test
	void updateFoodPreference_lenLaiTheCho_quenBuaDinh_loiChiDungBua() {
		UUID userId = planUser();
		Food pork = foods.save(new Food("Bánh mì thử " + UUID.randomUUID(), "1 ổ", new BigDecimal("380"),
				new BigDecimal("18"), new BigDecimal("45"), new BigDecimal("15"), "https://nguon.test"));
		pork.setIngredients("bột mì, hải sâm");
		foods.save(pork);
		Food first = planFood();
		String today = LocalDate.now().toString();
		String tomorrow = LocalDate.now().plusDays(1).toString();
		tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(pork)), day(tomorrow, "LUNCH", codeOf(first))));
		toolCallLog.setThreadId(savePendingCard(userId));
		tools.updateFoodPreference("Hải sâm", "AVOID", null);
		tools.mealPlanContext(null, null);

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(day(tomorrow, "LUNCH", codeOf(first))));

		// Món dính đã bị lọc khỏi foods nên không lấy mã bằng codeOf được: câu lỗi phải có mã M… ngay trước tên món.
		assertThat(r.error()).containsPattern("Bữa LUNCH ngày " + today + " thay M\\d+ " + java.util.regex.Pattern.quote(
				pork.getNameVi())).contains("bằng");
		toolCallLog.clear();
	}

	/**
	 * Soát 12-31: thẻ chờ dựng từ lượt trước; trước khi ghi Không ăn, admin tắt một món, người dùng tắt bữa phụ và tích
	 * đã ăn một dòng thẻ định bỏ. Bản giữ sẵn còn các thứ đó thì mỗi lần gửi lại vẫn lỗi tới lúc dừng.
	 */
	@Test
	void updateFoodPreference_lenLaiTheCho_boThuKhongConDung() {
		UUID userId = planUser();
		Food pork = foods.save(new Food("Bánh mì thử " + UUID.randomUUID(), "1 ổ", new BigDecimal("380"),
				new BigDecimal("18"), new BigDecimal("45"), new BigDecimal("15"), "https://nguon.test"));
		pork.setIngredients("bột mì, hải sâm");
		foods.save(pork);
		Food fruit = foods.save(new Food("Cam thử " + UUID.randomUUID(), "1 quả", new BigDecimal("60"), BigDecimal.ONE,
				new BigDecimal("15"), BigDecimal.ZERO, "https://nguon.test", "FRUIT"));
		Food gone = planFood();
		Food other = planFood();
		LocalDate tomorrow = LocalDate.now().plusDays(1);
		UUID entry = mealService.add(userId, tomorrow, List.of(new com.fitness.nutrition.dto.MealAddRequest.ItemRequest(
				"BREAKFAST", planFood().getId(), BigDecimal.ONE, false))).get(0).id();
		String entryCode = tools.mealPlanContext(LocalDate.now().toString(), tomorrow.toString()).days().get(1)
				.entries().get(0).code();
		String today = LocalDate.now().toString();
		assertThat(tools.proposeMealPlan(List.of(
				new AssistantTools.PlanDay(today, List.of(new AssistantTools.PlanMeal("LUNCH", List.of(
						new AssistantTools.PlanFood(codeOf(pork), null, null))), new AssistantTools.PlanMeal("SNACK",
								List.of(new AssistantTools.PlanFood(codeOf(fruit), null, null)))), null),
				new AssistantTools.PlanDay(tomorrow.toString(), List.of(new AssistantTools.PlanMeal("LUNCH", List.of(
						new AssistantTools.PlanFood(codeOf(other), null, null))), new AssistantTools.PlanMeal("DINNER",
								List.of(new AssistantTools.PlanFood(codeOf(gone), null, null)))), List.of(entryCode))))
				.error()).isNull();
		toolCallLog.setThreadId(savePendingCard(userId));
		gone.deactivate();
		foods.save(gone);
		nutritionSettings.patch(userId, new com.fitness.nutrition.dto.NutritionPrefsRequest(
				List.of("BREAKFAST", "LUNCH", "DINNER"), null, null));
		mealService.patch(userId, entry, new com.fitness.nutrition.dto.MealPatchRequest(null, null, true));
		tools.updateFoodPreference("Hải sâm", "AVOID", null);

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(planFood()))));

		assertThat(r.error()).isNull();
		toolCallLog.clear();
	}

	/** Soát 12-31: thẻ vừa dựng trong lượt có đồ ngọt người dùng xin, bị bỏ vì món dính: lên lại không bắt bỏ đồ ngọt. */
	@Test
	void updateFoodPreference_theVuaDungCoDoNgotXin_lenLaiGiuDoNgot() {
		planUser();
		Food pork = foods.save(new Food("Cơm chiên thịt heo thử " + UUID.randomUUID(), "1 đĩa", new BigDecimal("650"),
				new BigDecimal("25"), new BigDecimal("80"), new BigDecimal("22"), "https://nguon.test"));
		Food tea = foods.save(new Food("Trà sữa thử " + UUID.randomUUID(), "1 ly", new BigDecimal("300"),
				new BigDecimal("2"), new BigDecimal("50"), new BigDecimal("9"), "https://nguon.test", "SWEET"));
		// Nói rõ hai bữa: không thì luật cả ngày đủ calo đòi thêm bữa, ngoài điều test này xét.
		toolCallLog.setQuestion("bữa trưa với bữa phụ hôm nay có trà sữa nhé, à mình không ăn thịt heo");
		String today = LocalDate.now().toString();
		assertThat(tools.proposeMealPlan(List.of(new AssistantTools.PlanDay(today, List.of(
				new AssistantTools.PlanMeal("LUNCH", List.of(new AssistantTools.PlanFood(codeOf(pork), null, null))),
				new AssistantTools.PlanMeal("SNACK", List.of(new AssistantTools.PlanFood(codeOf(tea), true, null)))),
				null))).error()).isNull();
		tools.updateFoodPreference("Thịt heo", "AVOID", null);

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(List.of(day(today, "LUNCH", codeOf(planFood()))));

		assertThat(r.error()).isNull();
		toolCallLog.clear();
	}

	/** Soát 12-31: mô hình hay gửi "drop": [] khi gửi lại một bữa; mảng rỗng không xoá các dòng bỏ của bản nháp. */
	@Test
	void merge_dropRong_giuDropCu() {
		List<AssistantTools.PlanDay> before = List.of(new AssistantTools.PlanDay("2027-01-01", List.of(),
				List.of("D1")));
		List<AssistantTools.PlanDay> now = List.of(new AssistantTools.PlanDay("2027-01-01",
				List.of(new AssistantTools.PlanMeal("LUNCH", List.of())), List.of()));

		assertThat(AssistantTools.merge(before, now).get(0).drop()).containsExactly("D1");
	}

	/** Soát 12-31: ghi Không ăn rồi xin tuần khác thì không bắt đủ ngày của thẻ cũ, không thì không lên được thẻ nào. */
	@Test
	void updateFoodPreference_roiXinNgayKhac_lenDuoc() {
		UUID userId = planUser();
		Food pork = foods.save(new Food("Bánh mì thử " + UUID.randomUUID(), "1 ổ", new BigDecimal("380"),
				new BigDecimal("18"), new BigDecimal("45"), new BigDecimal("15"), "https://nguon.test"));
		pork.setIngredients("bột mì, hải sâm");
		foods.save(pork);
		toolCallLog.setThreadId(pendingCard(userId, pork));
		tools.updateFoodPreference("Hải sâm", "AVOID", null);

		AssistantTools.MealPlanResult r = tools.proposeMealPlan(tomorrowAt("LUNCH", codeOf(planFood())));

		assertThat(r.error()).isNull();
		toolCallLog.clear();
	}

	/** Lỗi đổi món sửa được thì giữ để nhắc mô hình; lỗi như ngày đã qua thì không, nhắc chỉ thay mất câu trả lời đúng. */
	@Test
	void proposeMealPlan_loiSuaDuoc_giuDeNhac() {
		planUser();
		String juice = sweetCode();

		tools.proposeMealPlan(List.of(day(LocalDate.now().toString(), "LUNCH", juice)));

		assertThat(toolCallLog.planErrorWithoutCard()).contains("đồ ngọt");
		toolCallLog.clear();
	}

	@Test
	void proposeMealPlan_loiKhongSuaDuoc_khongNhac() {
		planUser();
		String code = codeOf(planFood());

		String error = tools.proposeMealPlan(List.of(day(LocalDate.now().minusDays(1).toString(), "LUNCH", code)))
				.error();

		assertThat(error).contains("ngoài khoảng");
		assertThat(toolCallLog.planErrorWithoutCard()).isNull();
		toolCallLog.clear();
	}

	@Test
	void updateFoodPreference_theChoKhongCoMonDinh_khongNhacLenLai() {
		UUID userId = planUser();
		toolCallLog.setThreadId(pendingCard(userId));

		AssistantTools.PreferenceResult r = tools.updateFoodPreference("Hải sâm", "AVOID", null);

		assertThat(r.instruction()).doesNotContain("PHẢI gọi");
		assertThat(r.pendingFoods()).isNull();
		toolCallLog.clear();
	}

	@Test
	void updateFoodPreference_khongCoThe_khongNhacLenLai() {
		planUser();
		AssistantTools.PreferenceResult r = tools.updateFoodPreference("Thịt heo", "AVOID", null);

		assertThat(r.instruction()).doesNotContain("PHẢI gọi");
		toolCallLog.clear();
	}

	/** Eval M02 vòng 9: "không ăn thịt heo" mà mô hình gửi remove true, Hồ sơ không ghi gì. Code xét theo câu. */
	@Test
	void updateFoodPreference_cauNoiKhongAn_khongBo() {
		for (String q : List.of("Mình không ăn thịt heo, chỉ ăn bò với gà thôi", "minh khong an thit heo nhe")) {
			UUID userId = planUser();
			toolCallLog.setQuestion(q);

			AssistantTools.PreferenceResult r = tools.updateFoodPreference("Thịt heo", "AVOID", true);

			assertThat(nutritionSettings.get(userId).avoid()).as(q).containsExactly("Thịt heo");
			// Eval vòng 10: code lặng lẽ ghi thì mô hình thấy mục vẫn còn, gọi bỏ lại 7 lần, không ra thẻ.
			assertThat(r.instruction()).as(q).contains("KHÔNG gọi updateFoodPreference lại");
		}
		toolCallLog.clear();
	}

	/** Soát cuối: mô hình dựng thẻ rồi mới ghi Không ăn trong cùng lượt; thẻ có món vừa cấm thì bỏ để lên lại. */
	@Test
	void updateFoodPreference_theVuaDungCoMonVuaCam_choLenLai() {
		planUser();
		Food pork = foods.save(new Food("Cơm chiên thịt heo thử " + UUID.randomUUID(), "1 đĩa", new BigDecimal("650"),
				new BigDecimal("25"), new BigDecimal("80"), new BigDecimal("22"), "https://nguon.test"));
		assertThat(tools.proposeMealPlan(today(codeOf(pork), null, null)).error()).isNull();

		AssistantTools.PreferenceResult r = tools.updateFoodPreference("Thịt heo", "AVOID", null);

		assertThat(toolCallLog.card()).isNull();
		assertThat(r.pendingFoods()).singleElement().asString().contains(pork.getNameVi() + " (dính)");
		toolCallLog.clear();
	}

	@Test
	void updateFoodPreference_bo() {
		UUID userId = planUser();
		tools.updateFoodPreference("Tôm", "ALLERGY", null);
		tools.updateFoodPreference("tôm", "ALLERGY", true);

		assertThat(nutritionSettings.get(userId).allergies()).isEmpty();
		toolCallLog.clear();
	}

	@Test
	void checkFoodImpact_traTheVaGhiLog() {
		asUser(newAuthedUser(Role.USER).userId());
		Food tea = foods.save(new Food("Trà sữa thử " + UUID.randomUUID(), "1 ly", new BigDecimal("650"),
				BigDecimal.ONE, new BigDecimal("100"), new BigDecimal("20"), "https://nguon.test"));
		toolCallLog.clear();

		AssistantTools.FoodImpactResult r = tools.checkFoodImpact(tea.getNameVi(), 2.0);

		assertThat(r.impact().items()).singleElement().satisfies(i -> assertThat(i.servings()).isEqualByComparingTo("2"));
		assertThat(r.impact().after().kcal()).isEqualTo(1300);
		// NumberGuard coi "1.300" khác "1300": tool đưa sẵn số kiểu Việt để câu của model qua được kiểm số.
		assertThat(r.facts()).contains("1.300 calo");
		// Câu "món X bao nhiêu calo" (12-02): facts nêu calo và 3 chất của chính món theo khẩu phần, không chỉ tổng cả ngày.
		assertThat(r.facts()).contains("2 khẩu phần (1 ly) = 1.300 calo, đạm 2 g, tinh bột 200 g, béo 40 g");
		assertThat(toolCallLog.card().kind()).isEqualTo(CardResponse.MEAL_IMPACT);
		assertThat(toolCallLog.contextText()).contains("1.300");
		toolCallLog.clear();
	}

	/** Hỏi hai món trong một câu thì model gọi tool từng món: thẻ phải còn cả hai, món sau không đè món trước. */
	@Test
	void checkFoodImpact_haiMonTrongMotCau_theGiuCaHai() {
		asUser(newAuthedUser(Role.USER).userId());
		String ma = UUID.randomUUID().toString();
		Food pho = foods.save(new Food("Phở thử " + ma, "1 tô", new BigDecimal("450"), new BigDecimal("27"),
				new BigDecimal("54"), new BigDecimal("13"), "https://nguon.test"));
		Food tea = foods.save(new Food("Trà sữa thử " + ma, "1 ly", new BigDecimal("650"), BigDecimal.ONE,
				new BigDecimal("100"), new BigDecimal("20"), "https://nguon.test"));
		toolCallLog.clear();

		tools.checkFoodImpact(pho.getNameVi(), null);
		tools.checkFoodImpact(tea.getNameVi(), null);
		// Model hay gọi lại đúng món vừa tra: không thành hai dòng, lấy khẩu phần của lần sau.
		AssistantTools.FoodImpactResult last = tools.checkFoodImpact(tea.getNameVi(), 2.0);

		assertThat(toolCallLog.card().mealImpact().items()).extracting(i -> i.foodId() + " " + i.servings().intValue())
				.containsExactly(pho.getId() + " 1", tea.getId() + " 2");
		assertThat(toolCallLog.card().mealImpact().after().kcal()).isEqualTo(1750);
		// "Ăn phở hay trà sữa" cần tổng của riêng món đang tra, "ăn phở với trà sữa" cần tổng cả hai: model có đủ hai số.
		assertThat(last.facts()).contains("sau khi ăn: 1.300 calo")
				.contains("Nếu ăn cả " + pho.getNameVi() + " và " + tea.getNameVi() + ": cả ngày dự kiến 1.750 calo.");
		assertThat(toolCallLog.contextText()).contains("kcal=1300").contains("kcal=1750");
		toolCallLog.clear();
	}

	@Test
	void checkFoodImpact_khongCoMon_khongDoanSo() {
		asUser(newAuthedUser(Role.USER).userId());
		toolCallLog.clear();

		AssistantTools.FoodImpactResult r = tools.checkFoodImpact("món không ai biết xyz", null);

		assertThat(r.impact()).isNull();
		assertThat(r.instruction()).contains("chưa có trong danh sách");
		assertThat(toolCallLog.card()).isNull();
		toolCallLog.clear();
	}

	private void asUser(UUID userId) {
		Jwt jwt = Jwt.withTokenValue("test").header("alg", "none").subject(userId.toString())
				.claim("sub", userId.toString()).build();
		SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt));
	}
}
