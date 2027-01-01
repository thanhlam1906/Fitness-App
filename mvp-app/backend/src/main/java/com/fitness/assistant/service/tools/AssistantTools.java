package com.fitness.assistant.service.tools;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.ExerciseCardResponse;
import com.fitness.assistant.entity.AssistantMessage;
import com.fitness.assistant.repository.AssistantMessageRepository;
import com.fitness.assistant.service.CardService;
import com.fitness.assistant.service.FormCheckFacts;
import com.fitness.assistant.service.MealImpactText;
import com.fitness.assistant.service.MealPlanText;
import com.fitness.common.CurrentUser;
import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.dto.MealPlanContextResponse;
import com.fitness.nutrition.dto.MealTotalsResponse;
import com.fitness.nutrition.dto.MealPlanRequest;
import com.fitness.nutrition.dto.MealPlanResponse;
import com.fitness.nutrition.dto.NutritionSettingsResponse;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.service.FoodService;
import com.fitness.nutrition.service.FoodTerms;
import com.fitness.nutrition.service.MealImpactService;
import com.fitness.nutrition.service.MealPlanInvalidException;
import com.fitness.nutrition.service.MealPlanService;
import com.fitness.nutrition.service.NutritionSettingsService;
import com.fitness.program.entity.LoadDecision;
import com.fitness.program.entity.Program;
import com.fitness.program.entity.ScheduledExercise;
import com.fitness.program.entity.ScheduledWorkout;
import com.fitness.program.repository.LoadDecisionRepository;
import com.fitness.program.repository.ProgramRepository;
import com.fitness.program.repository.ScheduledExerciseRepository;
import com.fitness.program.repository.ScheduledWorkoutRepository;
import com.fitness.review.dto.ReviewResponse;
import com.fitness.review.repository.VideoReviewRequestRepository;
import com.fitness.review.service.ReviewService;
import com.fitness.workout.dto.ProgressResponse;
import com.fitness.workout.service.ProgressService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Nhóm B — concept-chatbot-v1.md §9: LLM GỌI hàm, không TÍNH. Mọi số trả về
 * đọc thẳng từ DB, không do LLM tự suy ra.
 *
 * Bất biến §9.1: KHÔNG tool nào nhận userId làm tham số. userId luôn lấy từ
 * CurrentUser (SecurityContext), không bao giờ từ input LLM — LLM nhận input
 * từ người dùng, nhận userId làm tham số là đường thẳng tới đọc dữ liệu
 * người khác.
 */
@Component
public class AssistantTools {

	private static final Logger log = LoggerFactory.getLogger(AssistantTools.class);

	private final CurrentUser currentUser;
	private final ProgramRepository programs;
	private final ScheduledWorkoutRepository scheduledWorkouts;
	private final ScheduledExerciseRepository scheduledExercises;
	private final ExerciseRepository exercises;
	private final LoadDecisionRepository loadDecisions;
	private final ProgressService progressService;
	private final ToolCallLog toolCallLog;
	private final CardService cards;
	private final FormCheckFacts formCheckFacts;
	private final ReviewService reviews;
	private final VideoReviewRequestRepository reviewRequests;
	private final FoodService foods;
	private final MealImpactService impacts;
	private final MealPlanService mealPlans;
	private final NutritionSettingsService nutritionSettings;
	private final AssistantMessageRepository messages;

	public AssistantTools(
			CurrentUser currentUser, ProgramRepository programs, ScheduledWorkoutRepository scheduledWorkouts,
			ScheduledExerciseRepository scheduledExercises, ExerciseRepository exercises,
			LoadDecisionRepository loadDecisions, ProgressService progressService, ToolCallLog toolCallLog,
			CardService cards, FormCheckFacts formCheckFacts, ReviewService reviews,
			VideoReviewRequestRepository reviewRequests, FoodService foods, MealImpactService impacts,
			MealPlanService mealPlans, NutritionSettingsService nutritionSettings, AssistantMessageRepository messages) {
		this.currentUser = currentUser;
		this.programs = programs;
		this.scheduledWorkouts = scheduledWorkouts;
		this.scheduledExercises = scheduledExercises;
		this.exercises = exercises;
		this.loadDecisions = loadDecisions;
		this.progressService = progressService;
		this.toolCallLog = toolCallLog;
		this.cards = cards;
		this.formCheckFacts = formCheckFacts;
		this.reviews = reviews;
		this.reviewRequests = reviewRequests;
		this.foods = foods;
		this.impacts = impacts;
		this.mealPlans = mealPlans;
		this.nutritionSettings = nutritionSettings;
		this.messages = messages;
	}

	// ── B2: "Tháng 10 có mấy buổi?", "Ngày mai tập gì?", "Tuần trước bỏ lỡ mấy buổi?" ──

	/** Khoảng dài nhất một lần hỏi — đủ cho "3 tháng tới", không đẩy cả năm lịch vào prompt. */
	static final int MAX_RANGE_DAYS = 93;

	/** dayVi kèm "2/10/2026" vì NumberGuard tách "2026-10-02" thành 2026, 10, 02 — thiếu "2" model hay viết. */
	public record ScheduleDay(LocalDate date, String dayVi, String label, String status, List<ExerciseTarget> exercises) {
	}

	/** reps ghi sẵn "5" hoặc "8–12": đưa hai số rời nhau thì đích một số thành "5-5 rep" trong câu trả lời. */
	public record ExerciseTarget(String exerciseName, int sets, String reps, BigDecimal loadKg) {
	}

	/**
	 * Mọi số đếm (total, byStatus, byLabel) do code tính — bất biến 1: model chỉ đọc lại,
	 * không tự đếm danh sách workouts.
	 */
	public record ScheduleRange(
			boolean hasActiveProgram, String error, LocalDate from, LocalDate to,
			LocalDate programStart, LocalDate programEnd, List<String> restDays, boolean rangeBeyondProgram,
			String exerciseFilter, List<String> matchedExercises,
			int total, Map<String, Integer> byStatus, Map<String, Integer> byLabel,
			ScheduleDay nextWorkout, List<ScheduleDay> workouts) {

		static ScheduleRange failed(boolean hasActiveProgram, String error) {
			return new ScheduleRange(hasActiveProgram, error, null, null, null, null, List.of(), false, null,
					List.of(), 0, Map.of(), Map.of(), null, List.of());
		}
	}

	@Tool(description = "Lấy lịch tập của người dùng đang hỏi trong khoảng ngày [from, to] (gồm cả hai đầu, "
			+ "định dạng yyyy-MM-dd, tối đa " + MAX_RANGE_DAYS + " ngày). Dùng cho MỌI câu hỏi về lịch: hôm nay/"
			+ "ngày mai tập gì, tuần này/tuần sau/tháng này có bao nhiêu buổi, đã tập hay bỏ lỡ mấy buổi, buổi "
			+ "tiếp theo khi nào, ngày nghỉ, chương trình kết thúc khi nào, một bài tập xuất hiện mấy buổi. "
			+ "Lấy from/to từ các mốc ngày (hôm nay, tuần này, tuần sau, tháng này...) ghi kèm câu hỏi, KHÔNG tự "
			+ "cộng trừ ngày. Có exercise thì MỌI kết quả (total, byStatus, workouts, nextWorkout) chỉ tính các "
			+ "buổi có bài đó; matchedExercises rỗng nghĩa là lịch không có bài nào khớp tên. "
			+ "Trả về: total (số buổi), byStatus (PLANNED=chưa tập, DONE=đã tập, MISSED=bỏ lỡ, SKIPPED=bỏ qua), "
			+ "byLabel (theo loại buổi), nextWorkout (buổi chưa tập gần nhất từ hôm nay), restDays, programStart/"
			+ "programEnd; rangeBeyondProgram=true nghĩa là một phần khoảng hỏi nằm ngoài chương trình — phải nói "
			+ "rõ lịch chỉ có từ programStart đến programEnd. Luôn dùng đúng các số đếm này, KHÔNG tự đếm lại "
			+ "danh sách workouts; liệt kê ngày thì liệt kê ĐỦ mọi phần tử của workouts. "
			+ "Không bao giờ hỏi hay đoán userId.")
	public ScheduleRange getSchedule(
			@ToolParam(description = "ngày đầu, yyyy-MM-dd") String from,
			@ToolParam(description = "ngày cuối, yyyy-MM-dd") String to,
			@ToolParam(required = false, description = "tên bài tập khi câu hỏi nói về một bài cụ thể (vd 'squat', "
					+ "'chống đẩy'); bỏ trống nếu không") String exercise) {
		ScheduleRange result = schedule(from, to, exercise);
		toolCallLog.record("getSchedule", result);
		return result;
	}

	private ScheduleRange schedule(String fromText, String toText, String exercise) {
		Optional<Program> program = programs.findByUserIdAndStatus(currentUser.id(), "ACTIVE");
		if (program.isEmpty()) {
			return ScheduleRange.failed(false, "Người dùng chưa có chương trình tập đang chạy.");
		}
		LocalDate from;
		LocalDate to;
		try {
			from = LocalDate.parse(fromText);
			to = LocalDate.parse(toText);
		} catch (RuntimeException e) {
			return ScheduleRange.failed(true, "from/to phải có dạng yyyy-MM-dd.");
		}
		if (to.isBefore(from) || from.plusDays(MAX_RANGE_DAYS - 1).isBefore(to)) {
			return ScheduleRange.failed(true,
					"Khoảng ngày không hợp lệ: to phải từ from trở đi và dài tối đa " + MAX_RANGE_DAYS + " ngày.");
		}

		LocalDate today = LocalDate.now();
		List<ScheduledWorkout> all = scheduledWorkouts.findByProgramIdOrderByScheduledOn(program.get().getId());
		Map<UUID, Exercise> exerciseById = exercises.findAll().stream()
				.collect(java.util.stream.Collectors.toMap(Exercise::getId, e -> e));

		// Có exercise thì lọc TOÀN BỘ kết quả (total, byStatus, workouts, nextWorkout) theo bài đó.
		// 10-02 thử thật: để riêng một trường đếm bên cạnh total thì model đọc total (12) thay vì 6.
		String filter = exercise == null || exercise.isBlank() ? null : exercise.strip().toLowerCase(Locale.ROOT);
		List<ScheduledWorkout> matching = filter == null ? all : all.stream()
				.filter(w -> exercisesOf(w, exerciseById).anyMatch(e -> matches(e, filter)))
				.toList();
		List<String> matchedExercises = filter == null ? List.of() : matching.stream()
				.flatMap(w -> exercisesOf(w, exerciseById))
				.filter(e -> matches(e, filter))
				.map(Exercise::getNameEn)
				.distinct()
				.toList();

		List<ScheduleDay> days = matching.stream()
				.filter(w -> !w.getScheduledOn().isBefore(from) && !w.getScheduledOn().isAfter(to))
				.map(w -> toDay(w, today, exerciseById))
				.toList();

		// Đủ 4 trạng thái kể cả 0 — "bỏ lỡ 0 buổi" là câu trả lời, không phải thiếu dữ liệu.
		Map<String, Integer> byStatus = new LinkedHashMap<>();
		List.of("PLANNED", "DONE", "MISSED", "SKIPPED").forEach(s -> byStatus.put(s, 0));
		Map<String, Integer> byLabel = new LinkedHashMap<>();
		days.forEach(d -> {
			byStatus.merge(d.status(), 1, Integer::sum);
			byLabel.merge(d.label(), 1, Integer::sum);
		});

		LocalDate programStart = program.get().getStartDate();
		LocalDate programEnd = all.isEmpty() ? programStart : all.get(all.size() - 1).getScheduledOn();
		ScheduleDay next = matching.stream()
				.filter(w -> "PLANNED".equals(w.getStatus()) && !w.getScheduledOn().isBefore(today))
				.findFirst()
				.map(w -> toDay(w, today, exerciseById))
				.orElse(null);

		return new ScheduleRange(true, null, from, to, programStart, programEnd,
				Arrays.stream(program.get().getRestDays()).map(d -> dayName(DayOfWeek.of(d))).toList(),
				from.isBefore(programStart) || to.isAfter(programEnd),
				filter, matchedExercises, days.size(), byStatus, byLabel, next, days);
	}

	private Stream<Exercise> exercisesOf(ScheduledWorkout w, Map<UUID, Exercise> exerciseById) {
		return scheduledExercises.findByScheduledWorkoutId(w.getId()).stream()
				.map(se -> exerciseById.get(se.getExerciseId()))
				.filter(java.util.Objects::nonNull);
	}

	private static boolean matches(Exercise e, String filter) {
		return Stream.of(e.getNameVi(), e.getNameEn(), e.getSlug())
				.anyMatch(name -> name != null && name.toLowerCase(Locale.ROOT).contains(filter));
	}

	private ScheduleDay toDay(ScheduledWorkout w, LocalDate today, Map<UUID, Exercise> exerciseById) {
		return new ScheduleDay(w.getScheduledOn(), dayVi(w.getScheduledOn()), w.getLabel(), w.displayStatus(today),
				scheduledExercises.findByScheduledWorkoutId(w.getId()).stream()
						.sorted(Comparator.comparingInt(ScheduledExercise::getOrderIndex))
						.map(se -> toTarget(se, exerciseById))
						.toList());
	}

	/** "Thứ 6, 2/10/2026" — dạng người Việt đọc và model hay chép lại nguyên văn. */
	public static String dayVi(LocalDate date) {
		return dayName(date.getDayOfWeek()) + ", " + date.getDayOfMonth() + "/" + date.getMonthValue() + "/"
				+ date.getYear();
	}

	private static String dayName(DayOfWeek day) {
		return day == DayOfWeek.SUNDAY ? "Chủ nhật" : "Thứ " + (day.getValue() + 1);
	}

	private ExerciseTarget toTarget(ScheduledExercise se, Map<UUID, Exercise> exerciseById) {
		Exercise exercise = exerciseById.get(se.getExerciseId());
		int min = se.getTargetReps();
		int max = se.getTargetRepsMax();
		return new ExerciseTarget(exercise == null ? "?" : exercise.getNameEn(), se.getTargetSets(),
				max > min ? min + "–" + max : String.valueOf(min), se.getTargetLoadKg());
	}

	// ── B1: "Tại sao tuần này giảm tải?" ────────────────────────────────────

	/**
	 * loadBeforeKg, loadAfterKg đọc từ lịch: thiếu chúng thì câu "từ 40 lên 42,5 kg" hay "mức tạ hiện tại" không
	 * có số nào để dựa, model tự cộng và NumberGuard chặn (NF14 staging 11-10).
	 */
	public record LoadChangeExplanation(
			boolean exerciseFound, boolean decisionFound, String exerciseName, String direction,
			BigDecimal deltaKg, BigDecimal loadBeforeKg, BigDecimal loadAfterKg, String explanation) {
	}

	@Tool(description = "Giải thích vì sao tải (mức tạ) của MỘT bài tập cụ thể vừa tăng, giảm, hay giữ nguyên "
			+ "ở lần gần nhất, và mức tạ hiện tại của bài đó. Trả về đúng lời giải thích đã lưu trong hệ thống, "
			+ "không tự bịa lý do khác. loadBeforeKg là mức tạ ở buổi dẫn tới quyết định, loadAfterKg là mức tạ "
			+ "các buổi sau đó (mức tạ hiện tại); null nghĩa là lịch đang chạy không có buổi đó, KHÔNG tự cộng trừ deltaKg.")
	public LoadChangeExplanation explainLoadChange(
			@ToolParam(description = "slug của bài tập, ví dụ 'barbell-back-squat'") String exerciseSlug) {
		Optional<Exercise> exercise = exercises.findBySlug(exerciseSlug);
		if (exercise.isEmpty()) {
			return logAndReturn(new LoadChangeExplanation(false, false, null, null, null, null, null,
					"Không tìm thấy bài tập với slug '" + exerciseSlug + "'."));
		}
		Optional<LoadDecision> decision = loadDecisions
				.findFirstByUserIdAndExerciseIdOrderByEffectiveFromDesc(currentUser.id(), exercise.get().getId());
		if (decision.isEmpty()) {
			return logAndReturn(new LoadChangeExplanation(true, false, exercise.get().getNameEn(), null, null, null,
					null, "Chưa có quyết định thay đổi tải nào được ghi nhận cho bài này."));
		}
		LoadDecision d = decision.get();
		// Quyết định ghi theo ngày buổi vừa tập, mức tạ mới áp cho các buổi sau ngày đó (ProgressionApplicationService).
		List<Object[]> loads = scheduledExercises.loadsByDate(d.getProgramId(), d.getExerciseId());
		BigDecimal before = loads.stream().filter(row -> d.getEffectiveFrom().equals(row[0]))
				.findFirst().map(row -> (BigDecimal) row[1]).orElse(null);
		// Quyết định thuộc chương trình cũ thì mức tạ sau đó không còn là mức tạ hiện tại.
		boolean activeProgram = programs.findByUserIdAndStatus(currentUser.id(), "ACTIVE")
				.map(p -> p.getId().equals(d.getProgramId())).orElse(false);
		BigDecimal after = !activeProgram ? null : loads.stream()
				.filter(row -> d.getEffectiveFrom().isBefore((LocalDate) row[0]))
				.findFirst().map(row -> (BigDecimal) row[1]).orElse(null);
		return logAndReturn(new LoadChangeExplanation(true, true, exercise.get().getNameEn(), d.getDirection(),
				d.getDeltaKg(), before, after, d.getMessageVi()));
	}

	private LoadChangeExplanation logAndReturn(LoadChangeExplanation result) {
		toolCallLog.record("explainLoadChange", result);
		return result;
	}

	// ── B3: "Tiến bộ thế nào?" ───────────────────────────────────────────────

	public record ProgressSummary(
			int weeks, long sessionsStarted, long sessionsFinished, BigDecimal totalTonnageKg, Double avgSessionRpe) {
	}

	// Mô tả nói rõ "đã bấm bắt đầu tập": 10-02 model dùng tool này cho "tháng 10 có bao nhiêu buổi"
	// và trả lời 0 vì người dùng chưa tập buổi nào, trong khi lịch có 20 buổi.
	@Tool(description = "Tóm tắt tiến bộ tập luyện N tuần gần nhất: số buổi người dùng ĐÃ BẤM BẮT ĐẦU / HOÀN "
			+ "THÀNH, tổng khối lượng đã nâng (tonnage, kg), RPE trung bình mỗi buổi. KHÔNG đếm buổi có trong lịch "
			+ "— hỏi lịch có bao nhiêu buổi, đã tập hay bỏ lỡ mấy buổi theo lịch thì dùng getSchedule.")
	public ProgressSummary getProgressSummary(
			@ToolParam(description = "số tuần muốn xem lại, ví dụ 4") int weeks) {
		// Cùng phép tính với màn Cài đặt › Tiến bộ — trợ lý và màn đó luôn ra cùng số.
		ProgressResponse p = progressService.summary(currentUser.id(), weeks);
		ProgressSummary result = new ProgressSummary(
				p.weeks(), p.sessionsStarted(), p.sessionsFinished(), p.totalTonnageKg(), p.avgSessionRpe());
		toolCallLog.record("getProgressSummary", result);
		return result;
	}

	// ── B4: "Cách tập chống đẩy?" — tra bài theo tên, kèm thẻ bài trong response ──

	// ponytail: 0.3 là mặc định của pg_trgm, chưa đo trên bộ tên thật (~1.330 bài). Chỉnh khi gặp ca sai:
	// tên thiếu chữ không ra bài (hạ ngưỡng) hoặc ra bài không liên quan (nâng ngưỡng).
	static final double MIN_NAME_SIMILARITY = 0.3;

	/**
	 * Bỏ hoa thường, khoảng trắng và - _ . , / ( ) ' để so tên ("push up" = "Push-up"). PHẢI cùng nghĩa với
	 * biểu thức regexp_replace trong ExerciseRepository.searchByName: SQL xếp bài khớp đúng lên đầu, đây giữ
	 * lại đúng bài đó. Cố ý không dùng \p{L} hay \W: tên Việt có dấu không được mất chữ.
	 */
	static String normalizeName(String name) {
		return name == null ? "" : name.toLowerCase(Locale.ROOT).replaceAll("[\\s_.,/()'-]", "");
	}

	/**
	 * instruction đi liền với dữ liệu: dặn trong system prompt thì model bỏ qua (11-03 thử thật với gpt-4o-mini:
	 * chép cả các bước kèm markdown ra câu trả lời), dặn ngay trong kết quả tool thì nó làm theo.
	 * AssistantService.answerWithCards là lưới an toàn của code khi model vẫn chép.
	 */
	public record ExerciseLookupResult(String instruction, List<ExerciseCardResponse> exercises) {
	}

	static final String INSTRUCTION_FOUND = "App đã hiện thẻ cho các bài này ngay dưới câu trả lời (ảnh động, cơ, "
			// "Văn bản thuần", không "chữ thường": tiếng Việt hiểu "chữ thường" là chữ không viết hoa, 11-03 model
			// đã mở đầu câu trả lời bằng chữ thường theo đúng nghĩa đó.
			+ "dụng cụ, các bước, lỗi hay gặp). Chỉ trả lời 1–2 câu văn bản thuần, viết hoa đầu câu như bình "
			+ "thường: một bài thì nói đây là cách tập bài đó; nhiều bài thì nói có bao nhiêu bài gần tên và mời "
			+ "bấm xem. KHÔNG liệt kê các bước, cơ, dụng cụ, KHÔNG dùng markdown.";

	static final String INSTRUCTION_EMPTY = "Thư viện không có bài nào gần tên này. Trả lời ngắn là không tìm "
			+ "thấy, gợi ý gõ tên tiếng Anh của bài.";

	@Tool(description = "Tra bài tập trong thư viện theo tên. Dùng khi người dùng hỏi cách tập, hướng dẫn, kỹ "
			+ "thuật của MỘT bài cụ thể. Truyền tên TIẾNG ANH thông dụng của bài; người dùng gõ tiếng Việt thì "
			+ "tự dịch sang tên tiếng Anh (vd 'chống đẩy' → 'push-up'). Trả về instruction (cách trả lời, làm "
			+ "đúng theo đó) và exercises: tối đa " + ToolCallLog.MAX_EXERCISE_CARDS + " bài gần tên nhất, mỗi bài "
			+ "gồm tên, nhóm cơ, dụng cụ, các bước, lỗi hay gặp; tên khớp đúng một bài thì chỉ trả bài đó. "
			+ "exercises rỗng nghĩa là thư viện không có bài đó.")
	public ExerciseLookupResult findExerciseGuide(
			@ToolParam(description = "tên tiếng Anh thông dụng của bài, ví dụ 'push-up', 'cable crossover'")
			String name) {
		String query = normalizeName(name);
		// Tên toàn dấu câu/khoảng trắng chuẩn hoá thành rỗng: không khớp được bài nào, khỏi hỏi DB (bài có
		// name_vi rỗng sẽ khớp "đúng" tên rỗng).
		List<Exercise> found = query.isEmpty() ? List.of()
				: exercises.searchByName(name.strip(), MIN_NAME_SIMILARITY, ToolCallLog.MAX_EXERCISE_CARDS, false);
		// Tên khớp đúng một bài thì các bài "gần tên" chỉ là nhiễu: "Push-up" không cần kèm "Incline push-up".
		List<Exercise> exact = found.stream()
				.filter(e -> query.equals(normalizeName(e.getNameEn())) || query.equals(normalizeName(e.getNameVi())))
				.limit(1)
				.toList();
		List<ExerciseCardResponse> cards = (exact.isEmpty() ? found : exact).stream()
				.map(ExerciseCardResponse::from)
				.toList();
		List<ExerciseCardResponse> forModel = cards.stream().map(ExerciseCardResponse::forModel).toList();
		// Ghi danh sách thẻ chứ không ghi cả ExerciseLookupResult: instruction có "1–2", ghi vào thì
		// NumberGuard coi 1 và 2 là số có căn cứ.
		toolCallLog.record("findExerciseGuide", forModel);
		// Thẻ hiện trên app do code thu ở đây, không do model viết lại: model chỉ nói 1-2 câu.
		toolCallLog.recordExerciseCards(cards);
		return new ExerciseLookupResult(cards.isEmpty() ? INSTRUCTION_EMPTY : INSTRUCTION_FOUND, forModel);
	}

	// ── Chấm form trong trợ lý (design-cham-form-chat-v1 §5.1, §5.4) ──

	/** Tên bài trả cho model; thẻ chấm form do code dựng và gửi kèm, model chỉ nói một câu. */
	public record GradableLookupResult(String instruction, List<String> exercises) {
	}

	static final String INSTRUCTION_GRADABLE = "App đã hiện thẻ chấm form ngay dưới câu trả lời. Chỉ trả lời một câu "
			+ "văn bản thuần, mời người dùng làm theo thẻ. KHÔNG tự nói gì về form hay kỹ thuật.";
	static final String INSTRUCTION_NOT_GRADABLE = "Thư viện chưa có bài này để chấm form. Trả lời ngắn như vậy, gợi "
			+ "ý gõ tên tiếng Anh của bài. KHÔNG tự nhận xét form.";

	@Tool(description = "Mở chấm form cho MỘT bài: dùng khi người dùng muốn chấm form, kiểm tra kỹ thuật, gửi video "
			+ "một bài cụ thể. Truyền tên TIẾNG ANH thông dụng của bài (vd 'chống đẩy' → 'push-up'). Giữ đúng mức cụ "
			+ "thể người dùng nói, KHÔNG tự thêm dụng cụ hay biến thể họ không nói (barbell, dumbbell, bodyweight…): "
			+ "'squat' thì truyền 'squat', app tự cho người dùng chọn nếu có nhiều bài. Chỉ tìm bài admin đã cài cách "
			+ "chấm. Không có tên bài thì KHÔNG gọi, hỏi lại người dùng muốn chấm bài nào.")
	public GradableLookupResult findGradableExercise(
			// Thử thật 11-30: ví dụ cũ 'bodyweight squat' dạy model tự gắn biến thể, "bài squat" thành Barbell Back Squat.
			@ToolParam(description = "tên tiếng Anh đúng như người dùng nói, ví dụ 'squat', 'push-up'") String name) {
		String query = normalizeName(name);
		List<Exercise> found = query.isEmpty() ? List.of()
				: exercises.searchByName(name.strip(), MIN_NAME_SIMILARITY, ToolCallLog.MAX_EXERCISE_CARDS, true);
		List<Exercise> exact = found.stream()
				.filter(e -> query.equals(normalizeName(e.getNameEn())) || query.equals(normalizeName(e.getNameVi())))
				.limit(1).toList();
		List<Exercise> shown = exact.isEmpty() ? found : exact;
		List<String> names = shown.stream().map(Exercise::getNameEn).toList();
		toolCallLog.record("findGradableExercise", names);
		if (shown.size() == 1) {
			toolCallLog.recordCard(cards.start(shown.get(0)));
		} else if (shown.size() > 1) {
			toolCallLog.recordCard(cards.pick(shown));
		}
		return new GradableLookupResult(shown.isEmpty() ? INSTRUCTION_NOT_GRADABLE : INSTRUCTION_GRADABLE, names);
	}

	/** Mục đã chấm được của một lần chấm; lý do không trả gì thì nằm ở note. */
	public record FormCheckResult(String exerciseNameEn, List<FormCheckFacts.CheckFact> checks, String note) {
	}

	@Tool(description = "Đọc kết quả chấm form (do code đo và so ngưỡng admin) của một lần chấm trong cuộc trò "
			+ "chuyện này. Chỉ được nói về form dựa trên kết quả này; không nói về mục không có trong danh sách.")
	public FormCheckResult getFormCheckResult(@ToolParam(description = "id lần chấm") String requestId) {
		UUID threadId = toolCallLog.threadId();
		UUID userId = currentUser.id();
		UUID id;
		try {
			id = UUID.fromString(requestId.strip());
		} catch (IllegalArgumentException | NullPointerException e) {
			id = null;
		}
		UUID finalId = id;
		boolean inThread = id != null && threadId != null && reviewRequests.findByIdAndUserId(id, userId)
				.filter(r -> threadId.equals(r.getThreadId()) && "DONE".equals(r.getStatus()) && "GRADE".equals(r.getKind()))
				.isPresent();
		if (!inThread) {
			FormCheckResult empty = new FormCheckResult(null, List.of(),
					"Không có lần chấm xong nào với id này trong cuộc trò chuyện.");
			toolCallLog.record("getFormCheckResult", empty);
			return empty;
		}
		ReviewResponse review = reviews.get(userId, finalId);
		FormCheckResult result = new FormCheckResult(review.exerciseName(), formCheckFacts.facts(review), null);
		toolCallLog.record("getFormCheckResult", result);
		return result;
	}

	// ── Thực đơn (design-thuc-don-v1 §8.3): "ăn thêm món X thì sao" ──

	/** impact null khi danh sách không có món. `facts` là số đã in kiểu Việt, model chỉ được dùng số ở đây. */
	public record FoodImpactResult(String instruction, String facts, MealImpactResponse impact) {
	}

	static final String INSTRUCTION_FOOD = "App đã hiện thẻ \"Nếu ăn thêm\" với đủ số dưới câu trả lời. Trả lời 1-2 câu "
			+ "văn bản thuần: món đó (theo khẩu phần) bao nhiêu calo, rồi cả ngày sau khi ăn là bao nhiêu calo so với mức "
			+ "nên ăn. Hỏi ăn nhiều món cùng lúc thì nói tổng ở câu \"Nếu ăn cả\"; hỏi chọn món này hay món kia thì nói "
			+ "tổng của riêng từng món. CHỈ dùng số có trong facts, viết y như facts. Không khuyên bớt món, không đổi "
			+ "thực đơn.";
	static final String INSTRUCTION_FOOD_EMPTY = "Danh sách món của app không có món này. Trả lời ngắn là món này chưa "
			+ "có trong danh sách, mời chọn món gần giống ở tab Thực đơn. KHÔNG đoán calo hay bất kỳ số nào.";

	@Tool(description = "Tra MỘT món ăn, đồ uống trong danh sách món của app: món đó bao nhiêu calo, đạm, tinh bột, béo, "
			+ "và nếu ăn thêm thì cả ngày hôm nay thành bao nhiêu so với thực đơn và mức nên ăn. Dùng khi người dùng hỏi "
			+ "kiểu 'phở bò bao nhiêu calo', 'trà sữa nhiều đạm không', 'ăn thêm X thì sao', 'uống 1 ly trà sữa có sao "
			+ "không', 'tối nay ăn phở được không'. Không dùng kho tài liệu cho câu hỏi số calo của một món. Truyền tên món tiếng Việt như người dùng nói. servings là "
			+ "số khẩu phần người dùng NÓI RÕ (vd '2 ly' → 2); không nói thì bỏ trống, không tự đoán.")
	public FoodImpactResult checkFoodImpact(
			@ToolParam(description = "tên món tiếng Việt, ví dụ 'trà sữa trân châu', 'phở bò'") String foodName,
			@ToolParam(required = false, description = "số khẩu phần người dùng nói, ví dụ 2; không nói thì bỏ trống")
			Double servings) {
		Optional<Food> food = foods.matchName(foodName);
		if (food.isEmpty()) {
			FoodImpactResult empty = new FoodImpactResult(INSTRUCTION_FOOD_EMPTY, null, null);
			toolCallLog.record("checkFoodImpact", "không có món");
			return empty;
		}
		MealImpactResponse impact = impacts.impact(currentUser.id(), LocalDate.now(), List.of(food.get()),
				List.of(servingsOf(servings)), List.of());
		// Hỏi hai món trong một câu thì model gọi tool từng món: món sau từng đè mất món trước trên thẻ.
		CardResponse shown = toolCallLog.card();
		MealImpactResponse all = shown != null && shown.mealImpact() != null
				? impacts.merge(shown.mealImpact(), impact) : impact;
		// "Ăn A hay B" cần tổng của riêng từng món, "ăn A với B" cần tổng cả hai: đưa đủ hai số, ghi rõ của món nào.
		String facts = MealImpactText.facts(impact)
				+ (all.items().size() > 1 ? " " + MealImpactText.together(all) : "");
		// Ghi cả facts (số kiểu Việt) lẫn khối số gốc làm căn cứ NumberGuard.
		toolCallLog.record("checkFoodImpact", facts + " " + impact + " " + all);
		toolCallLog.recordCard(CardResponse.mealImpact(all));
		return new FoodImpactResult(INSTRUCTION_FOOD, facts, impact);
	}

	// ── Lên thực đơn (design-dinh-duong-v1 §7.3): "lên thực đơn tuần này", "tôi không ăn thịt heo" ──

	/**
	 * Bối cảnh như mô hình thấy: id món và dòng đã đổi sang mã ngắn (M…, D…). foods null khi chưa có mức ăn; pending
	 * là thẻ đang chờ đồng ý của cuộc trò chuyện này, null khi không có.
	 */
	public record MealPlanContextResult(String instruction, String note, MealTotalsResponse target, List<String> meals,
			List<String> avoid, List<String> allergies, List<PlanFoodLine> foods, List<PlanDayLine> days,
			List<PendingDay> pending) {
	}

	public record PlanFoodLine(String code, String nameVi, String portionLabel, int kcal, int proteinG, int carbG,
			int fatG, String kind) {
	}

	public record PlanDayLine(LocalDate date, List<PlanEntryLine> entries) {
	}

	/** blocked: món dính Không ăn hay Dị ứng (code xét tên và nguyên liệu). */
	public record PlanEntryLine(String code, String meal, String nameVi, boolean eaten, boolean blocked) {
	}

	/** foods: "LUNCH M12 Bún chả", có tên để mô hình biết món nào dính Không ăn. */
	public record PendingDay(LocalDate date, List<String> foods, List<String> drop) {
	}

	public record PlanDay(
			@ToolParam(description = "ngày yyyy-MM-dd") String date,
			@ToolParam(required = false, description = "các bữa có món muốn thêm") List<PlanMeal> meals,
			// Lược đồ xếp trường theo chữ cái: "drop" đứng trước "meals". Eval 12-31: mọi lần JSON hỏng đều hỏng ở trường
			// bỏ món viết sau danh sách bữa vừa đóng.
			@ToolParam(required = false, description = "mã các dòng dự kiến muốn bỏ (D…, eaten false)")
			List<String> drop) {
	}

	public record PlanMeal(
			@ToolParam(description = "BREAKFAST, LUNCH, DINNER hay SNACK") String meal,
			@ToolParam(description = "các món muốn thêm vào bữa này") List<PlanFood> foods,
			@ToolParam(required = false, description = "CHỈ true khi người dùng muốn bỏ hết món của bữa này khỏi pending")
			Boolean clear) {

		public PlanMeal(String meal, List<PlanFood> foods) {
			this(meal, foods, null);
		}
	}

	public record PlanFood(
			@ToolParam(description = "mã món (M…) lấy trong foods của mealPlanContext") String foodId,
			@ToolParam(required = false, description = "CHỈ true khi câu của người dùng có tên món này, như 'thêm trà "
					+ "sữa'. Món bạn tự chọn để lên thực đơn thì bỏ trống, app tự tính khẩu phần") Boolean named,
			@ToolParam(required = false, description = "số khẩu phần người dùng NÓI RÕ, chỉ khi named true")
			Double servings) {
	}

	/** error khác null: đề xuất sai luật, không có thẻ; model sửa theo error rồi gọi lại. */
	public record MealPlanResult(String instruction, String error, String facts) {
	}

	/**
	 * pendingFoods: các bữa của thẻ đang chờ có món dính mục vừa ghi, "bữa LUNCH ngày 2026-12-31: Bánh mì" (code xét tên
	 * và nguyên liệu); null khi không có món nào.
	 */
	public record PreferenceResult(String instruction, List<String> avoid, List<String> allergies,
			List<String> pendingFoods) {
	}

	static final String INSTRUCTION_PLAN_CONTEXT = "Chọn món CHỈ trong foods, dùng đúng mã; đa dạng món giữa các bữa "
			+ "và các ngày, không lặp cùng bộ món mỗi ngày, hợp mức ăn. kind của món: MAIN món chính, SIDE món kèm, FRUIT "
			+ "trái cây, DRINK đồ uống, SWEET đồ ngọt, VEG rau, BASE món nền ít đạm (cơm trắng, bún, miến), SOUP canh. "
			+ "Bữa sáng, trưa, tối: chỉ cần MỘT món MAIN làm món chính. App tự ghép thêm món đạm, rau, trái cây, sữa, cơm "
			+ "cho đủ mức ăn nên KHÔNG cần gửi các món đó, trừ món người dùng muốn ăn. Bữa phụ: để trống "
			+ "danh sách món, app tự ghép, trừ món người dùng gọi tên. KHÔNG tự chọn món SWEET, chỉ thêm khi người dùng gọi tên. Người dùng không "
			+ "nói bữa nào thì mỗi ngày đủ các bữa trong meals, và đủ mọi ngày trong days. Mỗi món MAIN tự chọn có mặt tối đa "
			+ "một nửa số ngày của thẻ, làm tròn lên (7 ngày: tối đa 4 ngày), nên xoay vòng món chính giữa các ngày. Chỉ dùng các bữa trong meals; người dùng chỉ nói "
			+ "một bữa ('sáng mai ăn gì') thì chỉ gửi bữa đó. Món đang có trong days giữ thì không cần gửi; muốn "
			+ "bỏ món chưa ăn (eaten false) thì đưa mã dòng vào drop, không bỏ món đã ăn. pending là thẻ thực "
			+ "đơn chưa đồng ý của cuộc trò chuyện này, CHỈ dùng khi người dùng đổi ý về chính thẻ đó (đổi món, bỏ món, "
			+ "thêm món): gọi proposeMealPlan với edit true và CHỈ gửi các bữa cần đổi, mỗi bữa đủ món của bữa đó; app "
			+ "giữ nguyên các ngày, bữa khác của pending. Người dùng muốn bỏ hết món của một bữa thì gửi bữa đó với clear "
			+ "true. Hỏi ngày hay bữa khác thì bỏ qua pending. Lên thực đơn mới thì "
			+ "gọi proposeMealPlan cho cả khoảng ngày. Không tự tính calo hay khẩu phần, app tính. note khác "
			+ "null thì nói lại note cho người dùng. avoid và allergies: app đã bỏ khỏi foods mọi món có tên hay nguyên "
			+ "liệu dính các mục đó. Dòng trong days có blocked true là món dính các mục đó: chưa ăn thì đưa mã dòng vào "
			+ "drop.";
	// 8: mô hình hay gửi 2-3 bản sửa cùng một lượt viết, mỗi bản tính một lần (eval 12-31 vòng 4: hết 4 lần khi chỉ còn
	// thiếu một bữa). Giờ của lượt đã có PLAN_TIME_LIMIT_MS chặn.
	public static final int MAX_PLAN_TRIES = 8;
	public static final long PLAN_TIME_LIMIT_MS = 50_000;
	static final String PLAN_STOP = "Dừng: đã thử nhiều lần chưa được. KHÔNG gọi proposeMealPlan nữa. Nói người dùng "
			+ "chưa lên được thực đơn lần này, nêu ngắn lý do theo lỗi gần nhất, mời nói cụ thể hơn. KHÔNG nói số nào.";
	static final String INSTRUCTION_PLAN_NO_TARGET = "Chưa có mức ăn mỗi ngày nên chưa lên được thực đơn. Mời người "
			+ "dùng điền cân nặng, chiều cao, năm sinh ở Hồ sơ, hoặc tự đặt mức ăn ở tab Thực đơn. KHÔNG nói số nào.";
	static final String INSTRUCTION_PLAN = "App đã hiện thẻ thực đơn với đủ số dưới câu trả lời. Trả lời 1-2 câu văn "
			+ "bản thuần: đã lên thực đơn cho ngày nào, mời xem thẻ và bấm đồng ý. Không kể lại từng món, khẩu phần hay calo "
			+ "từng ngày. "
			+ "Số nào nói ra phải có trong facts, viết y như facts.";
	static final String INSTRUCTION_PREF_PENDING = "Đã ghi vào Hồ sơ. Thẻ thực đơn đang chờ đồng ý có món dính mục vừa "
			+ "ghi ở các bữa trong pendingFoods (app đã xét tên và nguyên liệu). App đã giữ sẵn mọi bữa khác của thẻ. PHẢI "
			+ "gọi tiếp mealPlanContext rồi proposeMealPlan CHỈ với các bữa trong pendingFoods: mỗi bữa gửi lại các món "
			+ "giữ đúng mã, thay món ghi (dính) bằng món khác trong foods. Rồi nói rõ đã ghi gì và đã đổi thẻ, ví dụ \"Mình đã ghi Thịt heo vào mục Không ăn trong Hồ sơ, "
			+ "và đổi các món có thịt heo.\"";
	static final String INSTRUCTION_PREF = "Đã ghi vào Hồ sơ. Nói rõ đã ghi gì, ví dụ \"Mình đã ghi Thịt heo vào mục "
			+ "Không ăn trong Hồ sơ.\"; bỏ thì \"Mình đã bỏ Thịt heo khỏi mục Không ăn.\" Người dùng còn nhờ đổi thực "
			+ "đơn thì gọi tiếp mealPlanContext rồi proposeMealPlan.";

	@Tool(description = "Lấy bối cảnh để lên hay đổi thực đơn cho người dùng: mức ăn, các bữa đã bật, Không ăn, Dị "
			+ "ứng, danh sách món được chọn (mã, tên, calo, đạm, tinh bột, béo một khẩu phần), các món đang có từng ngày "
			+ "và thẻ thực đơn đang chờ đồng ý (pending). Dùng khi người dùng nhờ 'lên thực đơn tuần này', 'ngày mai ăn "
			+ "gì cho đủ đạm', 'đổi bữa tối thứ Ba', 'bỏ trà sữa đi', hay nói một ý về thẻ thực đơn vừa đề xuất. Gọi "
			+ "xong thì gọi proposeMealPlan.")
	public MealPlanContextResult mealPlanContext(
			@ToolParam(required = false, description = "ngày bắt đầu yyyy-MM-dd; không nói thì bỏ trống (hôm nay)")
			String from,
			@ToolParam(required = false, description = "ngày cuối yyyy-MM-dd; một ngày thì bỏ trống") String to) {
		UUID userId = currentUser.id();
		LocalDate today = LocalDate.now();
		LocalDate start = dateOrNull(from);
		LocalDate end = dateOrNull(to);
		if (weekAsked()) {
			LocalDate first = start == null || start.isBefore(today) ? today : start;
			if (end == null || end.isBefore(first.plusDays(WEEK_DAYS - 1))) {
				end = first.plusDays(WEEK_DAYS - 1);
			}
		}
		MealPlanContextResponse c = mealPlans.context(userId, start, end, today);
		if (c.target() == null) {
			toolCallLog.record("mealPlanContext", "chưa có mức ăn");
			return new MealPlanContextResult(INSTRUCTION_PLAN_NO_TARGET, null, null, null, null, null, null, null, null);
		}
		// Eval 12-31 vòng 29-34: đang lên lại thẻ sau khi ghi Không ăn mà đưa thẻ cũ thì mô hình chép cả tuần, kèm món
		// dính, hỏng 10/10 vòng. App đã giữ sẵn thẻ đó (redoDraft), mô hình chỉ gửi các bữa đổi.
		List<PendingDay> pending = toolCallLog.redoCard() != null ? null : pendingHere(userId)
				.map(m -> cards.build(m.getCards(), userId)).map(card -> pendingOf(card.mealPlan())).orElse(null);
		// Eval 12-31: dặn "không tự chọn đồ ngọt" mà mô hình vẫn chọn, gửi lại mấy lần rồi bỏ cuộc. Đồ ngọt chỉ có trong
		// danh sách khi câu hỏi gọi tên món đó ("thêm trà sữa"), cùng cách xét món gọi tên như fixedServings.
		String q = toolCallLog.question();
		List<MealPlanContextResponse.FoodLineResponse> offered = c.foods().stream()
				.filter(f -> !"SWEET".equals(f.kind()) || (q != null && namedIn(f.nameVi(), q))).toList();
		// Chỉ ghi note: số của danh sách món mà vào căn cứ NumberGuard thì mọi số trùng calo một món đều lọt.
		toolCallLog.record("mealPlanContext", c.note() == null ? "" : c.note());
		toolCallLog.markPlanContext();
		return new MealPlanContextResult(INSTRUCTION_PLAN_CONTEXT, c.note(), c.target(), c.meals(), c.avoid(),
				c.allergies(),
				offered.stream().map(f -> new PlanFoodLine(toolCallLog.code("M", f.id()), f.nameVi(), f.portionLabel(),
						f.kcal(), f.proteinG(), f.carbG(), f.fatG(), f.kind())).toList(),
				c.days().stream().map(d -> new PlanDayLine(d.date(), d.entries().stream().map(e -> new PlanEntryLine(
						toolCallLog.code("D", e.id()), e.meal(), e.nameVi(), e.eaten(), e.blocked())).toList())).toList(),
				pending);
	}

	/**
	 * Thẻ đang chờ của đúng cuộc trò chuyện này. Eval 12-29 M05: đưa thẻ của cuộc khác thì hỏi "sáng mai ăn gì" mô hình
	 * chép cả ngày của thẻ đó vào bữa sáng.
	 */
	private Optional<AssistantMessage> pendingHere(UUID userId) {
		return messages.findLatestPendingPlan(userId).filter(m -> m.getThreadId().equals(toolCallLog.threadId()));
	}

	private List<PendingDay> pendingOf(MealPlanResponse p) {
		return p.days().stream().map(d -> new PendingDay(d.date(),
				d.added().stream().map(l -> l.meal() + " " + toolCallLog.code("M", l.foodId()) + " " + l.nameVi())
						.toList(),
				d.removed().stream().map(l -> toolCallLog.code("D", l.entryId())).toList())).toList();
	}

	public MealPlanResult proposeMealPlan(List<PlanDay> days) {
		return proposeMealPlan(days, null);
	}

	@Tool(description = "Gửi đề xuất thực đơn để app dựng thẻ cho người dùng bấm đồng ý. Mỗi ngày: các bữa (chỉ bữa "
			+ "đã bật) với id món lấy trong foods của mealPlanContext, và id các dòng dự kiến muốn bỏ. KHÔNG gửi khẩu "
			+ "phần: app tự tính cho đủ mức ăn. Món người dùng gọi đích danh thì named true, servings là số khẩu phần họ "
			+ "nói rõ ('2 trứng' → 2), không nói thì bỏ trống. Có error thì sửa theo error rồi gọi lại.")
	public MealPlanResult proposeMealPlan(@ToolParam(description = "các ngày của thực đơn") List<PlanDay> days,
			@ToolParam(required = false, description = "true khi đổi, bỏ, thêm món trên thẻ pending và days chỉ có các "
					+ "bữa cần đổi") Boolean edit) {
		// Eval 12-30 vòng 8: dựng thẻ 5 ngày xong mô hình gửi thêm một ngày, thẻ bị đè còn một ngày mà câu trả lời vẫn
		// kể 5 ngày. Một lượt một thẻ.
		if (toolCallLog.card() != null && CardResponse.MEAL_PLAN.equals(toolCallLog.card().kind())) {
			toolCallLog.record("proposeMealPlan", "đã có thẻ");
			return new MealPlanResult(null, "Thẻ thực đơn đã dựng ở lần gọi trước trong lượt này, không gọi lại. Trả lời "
					+ "người dùng theo facts của lần đó.", null);
		}
		// Eval 12-30 vòng 5: hơn 40 lần gửi lại trong một lượt, chờ 240 giây rồi vẫn bỏ cuộc. Eval 12-31 vòng 2: 7 lần
		// gửi, lượt 80 giây, sát mốc 100 giây của nginx và Cloudflare: quá PLAN_TIME_LIMIT_MS thì cũng dừng, còn giờ cho
		// một lần mô hình viết lại và câu trả lời cuối.
		if (toolCallLog.toolNames().stream().filter("proposeMealPlan"::equals).count() >= MAX_PLAN_TRIES
				|| toolCallLog.turnMillis() > PLAN_TIME_LIMIT_MS) {
			toolCallLog.record("proposeMealPlan", "dừng");
			toolCallLog.setPlanError(null);
			return new MealPlanResult(null, PLAN_STOP, null);
		}
		// Đọc thẻ đang chờ một lần cho cả lượt gửi (soát hiệu năng 01-01: thẻ ghép món dài gấp ba).
		MealPlanResponse pending = pendingHere(currentUser.id())
				.map(m -> cards.build(m.getCards(), currentUser.id()).mealPlan()).orElse(null);
		// Thẻ mà lần gửi này sửa (lên lại sau Không ăn, hay sửa thẻ đang chờ); null khi là thực đơn mới. Gửi ngày ngoài
		// thẻ, hay ngày đã qua, thì là thực đơn mới.
		MealPlanResponse base = toolCallLog.redoCard() != null ? toolCallLog.redoCard()
				: Boolean.TRUE.equals(edit) || clears(days) ? pending : null;
		List<LocalDate> baseDates = base == null ? List.of()
				: toolCallLog.redoCard() != null ? toolCallLog.redoDays()
						: base.days().stream().map(MealPlanResponse.DayResponse::date)
								.filter(d -> !d.isBefore(LocalDate.now())).toList();
		if (!within(days, baseDates)) {
			base = null;
		}
		List<PlanDay> before = toolCallLog.failedDraft();
		if (before == null && base != null) {
			before = baseDraft(base, baseDates);
		}
		List<PlanDay> sent = merge(before, days);
		// Eval 12-31: nhận lỗi rồi gửi lại y nguyên tới lúc hết giờ. Ghép xong vẫn y hệt lần lỗi trước thì nói thẳng.
		boolean same = sent != null && sent.equals(toolCallLog.lastFailed());
		try {
			checkWeek(sent);
			checkRedoDays(sent);
			checkAskedMeals(sent);
			MealPlanRequest draft = draftOf(sent, pending, base);
			MealPlanResponse plan = mealPlans.propose(currentUser.id(), draft, LocalDate.now(),
					fillOf(draft, pending, base != null));
			String facts = MealPlanText.facts(plan);
			toolCallLog.setFailedDraft(null);
			toolCallLog.setLastFailed(null);
			toolCallLog.setRedoDays(null);
			toolCallLog.setPlanError(null);
			toolCallLog.recordCard(CardResponse.mealPlan(plan));
			// Ghi cả facts (số kiểu Việt) lẫn khối số gốc làm căn cứ NumberGuard, như checkFoodImpact.
			toolCallLog.record("proposeMealPlan", facts + " " + plan);
			return new MealPlanResult(INSTRUCTION_PLAN, null, facts);
		} catch (MealPlanInvalidException | IllegalArgumentException e) {
			if (e instanceof MealPlanInvalidException m && m.partial()) {
				toolCallLog.setFailedDraft(sent);
			}
			toolCallLog.setLastFailed(sent);
			log.debug("proposeMealPlan trả lại: {}", e.getMessage());
			toolCallLog.record("proposeMealPlan", "lỗi");
			String error = toolCallLog.coded(e.getMessage());
			// Chỉ lỗi đổi món, đổi mã sửa được mới để nhắc: "ngày đã qua", "bữa chưa bật" thì mô hình đã trả lời đúng
			// bằng chữ, nhắc chỉ làm nó gửi mãi tới lúc dừng (soát 12-31).
			boolean fixable = e instanceof IllegalArgumentException
					|| e instanceof MealPlanInvalidException invalid && invalid.partial();
			toolCallLog.setPlanError(fixable ? error : null);
			return new MealPlanResult(null, same ? "Lần này gửi y hệt lần trước nên vẫn sai, phải đổi món theo lỗi: " + error
					: error, null);
		}
	}

	@Tool(description = "Thêm hay bỏ một mục ở Không ăn (list AVOID) hay Dị ứng (list ALLERGY) trong Hồ sơ. CHỈ gọi "
			+ "khi người dùng nói về CHÍNH MÌNH: 'tôi không ăn thịt heo', 'tôi dị ứng tôm', 'giờ tôi ăn heo lại rồi' "
			+ "(remove true). KHÔNG gọi khi người dùng chỉ hỏi về một món, như 'thịt heo nhiều calo không'.")
	public PreferenceResult updateFoodPreference(
			@ToolParam(description = "tên ngắn như người dùng nói, ví dụ 'Thịt heo', 'Tôm'") String term,
			@ToolParam(description = "AVOID hay ALLERGY") String list,
			@ToolParam(required = false, description = "true khi bỏ mục khỏi danh sách") Boolean remove) {
		UUID userId = currentUser.id();
		boolean allergy = "ALLERGY".equalsIgnoreCase(list);
		// Eval vòng 10: "không ăn thịt heo" mà mô hình gửi remove true. Code ghi, và nói rõ để mô hình khỏi gọi bỏ lại.
		boolean kept = Boolean.TRUE.equals(remove) && saysNoEat(term);
		boolean drop = Boolean.TRUE.equals(remove) && !kept;
		try {
			NutritionSettingsResponse s = drop ? nutritionSettings.removeTerm(userId, term, allergy)
					: nutritionSettings.addTerm(userId, term, allergy);
			toolCallLog.record("updateFoodPreference", (drop ? "bỏ " : "ghi ") + term);
			// Thẻ vừa dựng trong lượt này có món vừa cấm (mô hình lên thẻ trước, ghi Không ăn sau): bỏ thẻ để lên lại,
			// không thì luật một lượt một thẻ giữ món bị cấm.
			CardResponse built = toolCallLog.card();
			List<String> builtBlocked = drop || built == null || !CardResponse.MEAL_PLAN.equals(built.kind()) ? List.of()
					: mealPlans.blockedNames(built.mealPlan(), List.of(term));
			if (!builtBlocked.isEmpty()) {
				toolCallLog.recordCard(null);
			}
			// Kiểm UI 12-29: chỉ dặn "còn nhờ đổi thì lên lại" thì mô hình ghi xong là hỏi lại, thẻ cũ vẫn còn món vừa cấm.
			// Kiểm 12-31: để mô hình tự xét món nào có thịt heo thì lọt Bánh mì thịt mà vẫn nói đã đổi; code xét theo nguyên
			// liệu, chỉ nhắc lên lại khi thẻ có món dính.
			MealPlanResponse redo = null;
			List<String> pending = null;
			if (!drop && !builtBlocked.isEmpty()) {
				redo = built.mealPlan();
				pending = builtBlocked;
			} else if (!drop) {
				Optional<MealPlanResponse> card = pendingHere(userId).map(m -> cards.build(m.getCards(), userId).mealPlan());
				List<String> names = card.map(p -> mealPlans.blockedNames(p, List.of(term))).orElse(List.of());
				if (!names.isEmpty()) {
					redo = card.get();
					pending = names;
				}
			}
			if (redo != null) {
				// Eval 12-31 vòng 13: thẻ 7 ngày có món dính thịt heo, mô hình lên lại có 4 ngày, mất 3 ngày của thẻ cũ.
				toolCallLog.setRedoDays(redo.days().stream().map(MealPlanResponse.DayResponse::date)
						.filter(d -> !d.isBefore(LocalDate.now())).toList());
				toolCallLog.setRedoCard(redo);
				// Soát 12-31: chỉ nêu món dính thì mô hình gửi bữa chỉ có món thay, mất món giữ; nêu cả bữa kèm mã.
				List<String> names = pending;
				pending = redo.days().stream().filter(d -> !d.date().isBefore(LocalDate.now()))
						.flatMap(d -> d.added().stream().filter(l -> names.contains(l.nameVi()))
								.map(MealPlanResponse.LineResponse::meal).distinct()
								.map(meal -> "bữa " + meal + " ngày " + d.date() + ": " + d.added().stream()
										.filter(l -> l.meal().equals(meal))
										.map(l -> toolCallLog.code("M", l.foodId()) + " " + l.nameVi()
												+ (names.contains(l.nameVi()) ? " (dính)" : ""))
										.collect(Collectors.joining(", "))))
						.toList();
			}
			String instruction = pending != null ? INSTRUCTION_PREF_PENDING : INSTRUCTION_PREF;
			return new PreferenceResult(kept ? "Người dùng nói KHÔNG ăn " + term + " nên app đã GHI vào danh sách, không "
					+ "bỏ. KHÔNG gọi updateFoodPreference lại cho mục này. " + instruction : instruction, s.avoid(),
					s.allergies(), pending);
		} catch (ResponseStatusException e) {
			// Câu lỗi do code viết ("Tối đa 20 mục"): vào căn cứ để model nói lại được.
			toolCallLog.record("updateFoodPreference", e.getReason());
			return new PreferenceResult("Không ghi được: " + e.getReason() + ". Nói lại cho người dùng, không nói là đã "
					+ "ghi.", null, null, null);
		}
	}

	/**
	 * Thẻ phải lên lại sau khi ghi Không ăn, làm bản nháp cho lần gửi đầu: mô hình chỉ gửi các bữa đổi, bữa nào còn món
	 * dính thì bước kiểm báo đúng bữa đó kèm món thay. null khi không lên lại thẻ, hay lần gửi có ngày ngoài thẻ (người
	 * dùng xin ngày khác, checkRedoDays bỏ). ponytail: khẩu phần code tính lại, số người dùng tự nói ở thẻ cũ không giữ
	 * (trừ đồ ngọt, pendingSweets); cần giữ thì lưu khẩu phần cố định vào thẻ.
	 */
	/** Bỏ hết một bữa chỉ có nghĩa trên thẻ đang chờ; mô hình hay quên edit (log thử 01-01). */
	private static boolean clears(List<PlanDay> days) {
		return days != null && days.stream().anyMatch(d -> d.meals() != null
				&& d.meals().stream().anyMatch(m -> Boolean.TRUE.equals(m.clear())));
	}

	/** Mọi ngày gửi lên đều nằm trong các ngày này. */
	private static boolean within(List<PlanDay> days, List<LocalDate> dates) {
		return days != null && days.stream().map(d -> dateOrNull(d.date())).allMatch(d -> d != null && dates.contains(d));
	}

	private List<PlanDay> baseDraft(MealPlanResponse card, List<LocalDate> redo) {
		// Soát 12-31: thẻ dựng từ lượt trước, từ đó món bị admin tắt, bữa bị người dùng tắt, dòng định bỏ đã tích ăn
		// hay đã xoá. Còn trong bản giữ sẵn thì mô hình không gỡ được, mỗi lần gửi lại vẫn lỗi tới lúc dừng.
		MealPlanContextResponse c = mealPlans.context(currentUser.id(), redo.get(0), redo.get(redo.size() - 1),
				LocalDate.now());
		Set<UUID> offered = c.foods().stream().map(MealPlanContextResponse.FoodLineResponse::id)
				.collect(Collectors.toSet());
		Set<UUID> open = c.days().stream().flatMap(d -> d.entries().stream()).filter(e -> !e.eaten())
				.map(MealPlanContextResponse.EntryLineResponse::id).collect(Collectors.toSet());
		// Món dính Không ăn không có trong foods nhưng vẫn giữ: bước kiểm báo đúng bữa kèm món thay.
		Predicate<UUID> active = id -> offered.contains(id) || isActive(id);
		return card.days().stream().filter(d -> redo.contains(d.date())).map(d -> new PlanDay(d.date().toString(),
				d.added().stream().filter(l -> c.meals().contains(l.meal()) && active.test(l.foodId()))
						.collect(Collectors.groupingBy(MealPlanResponse.LineResponse::meal, LinkedHashMap::new,
								Collectors.mapping(l -> new PlanFood(toolCallLog.code("M", l.foodId()), null, null),
										Collectors.toList())))
						.entrySet().stream().map(e -> new PlanMeal(e.getKey(), e.getValue())).toList(),
				d.removed().stream().filter(l -> open.contains(l.entryId())).map(l -> toolCallLog.code("D", l.entryId()))
						.toList()))
				.toList();
	}

	private boolean isActive(UUID foodId) {
		try {
			foods.findActive(foodId);
			return true;
		} catch (ResponseStatusException e) {
			return false;
		}
	}

	/**
	 * Eval 12-30 vòng 8, 11: sau lỗi "bữa quá ít, lặp món" mô hình hay chỉ gửi lại phần sửa, thẻ còn một ngày hay hai bữa
	 * tối. Ngày, bữa không gửi lại thì lấy của lần gửi lỗi trước trong lượt; bữa gửi lại thay nguyên bữa.
	 */
	static List<PlanDay> merge(List<PlanDay> before, List<PlanDay> now) {
		if (before == null || now == null) {
			return now;
		}
		Map<String, PlanDay> byDate = new LinkedHashMap<>();
		before.forEach(d -> byDate.put(d.date(), d));
		for (PlanDay d : now) {
			PlanDay old = byDate.get(d.date());
			if (old == null) {
				byDate.put(d.date(), d);
				continue;
			}
			Map<String, PlanMeal> meals = new LinkedHashMap<>();
			Stream.of(old.meals(), d.meals()).filter(java.util.Objects::nonNull).flatMap(List::stream)
					.forEach(m -> {
						String key = m.meal() == null ? null : m.meal().toUpperCase(Locale.ROOT);
						// Bữa rỗng không đè bữa đang có (log thử 01-01: sửa một bữa mà gửi kèm bữa rỗng của ngày khác,
						// cả thẻ bị ghép lại). Muốn bỏ hết món của bữa thì clear.
						if (Boolean.TRUE.equals(m.clear())) {
							meals.remove(key);
						} else if (m.foods() != null && !m.foods().isEmpty() || !meals.containsKey(key)) {
							meals.put(key, m);
						}
					});
			// Soát 12-31: mô hình hay gửi "drop": [] khi gửi lại một bữa; mảng rỗng không xoá dòng bỏ của bản trước.
			byDate.put(d.date(), new PlanDay(d.date(), new ArrayList<>(meals.values()),
					d.drop() != null && !d.drop().isEmpty() ? d.drop() : old.drop()));
		}
		return new ArrayList<>(byDate.values());
	}

	/**
	 * Eval M02 12-30 vòng 9: "mình không ăn thịt heo" mà mô hình gửi remove true, Hồ sơ không ghi gì. Câu có "không ăn",
	 * "kiêng", "dị ứng" liền trước mục thì code không bỏ, như fixedServings không tin cờ của mô hình.
	 */
	private boolean saysNoEat(String term) {
		String q = toolCallLog.question();
		return q != null && term != null && Stream.of("khong an ", "kieng ", "di ung ")
				.anyMatch(p -> FoodTerms.blocks(FoodService.fold(p + term), q));
	}

	// ponytail: dò vài cụm hay gặp ("sáng mai", "bữa tối"), gõ không dấu để khớp cả câu có dấu lẫn không dấu;
	// "sáng thứ Ba" không khớp thì không giới hạn.
	static final int WEEK_DAYS = 7;
	private static final List<String> WEEK_WORDS = List.of("tuan", "7 ngay", "bay ngay");
	/** Cụm chắc chắn là cả tuần: thắng chữ chỉ ngày ("từ mai lên thực đơn cả tuần"). */
	private static final List<String> WHOLE_WEEK_WORDS = List.of("ca tuan", "7 ngay", "bay ngay", "1 tuan",
			"mot tuan");
	/** "này" và "nay" bỏ dấu trùng nhau, nên chỉ lấy cụm có chữ trước ("tối nay"), không lấy "nay" đứng riêng. */
	private static final List<String> ONE_DAY_WORDS = List.of("hom nay", "toi nay", "trua nay", "sang nay", "ngay mai",
			"mai", "thu hai", "thu ba", "thu tu", "thu nam", "thu sau", "thu bay", "thu 2", "thu 3", "thu 4", "thu 5",
			"thu 6", "thu 7", "chu nhat", "cn", "t2", "t3", "t4", "t5", "t6", "t7");
	private static final Map<String, List<String>> MEAL_WORDS = Map.of(
			"BREAKFAST", List.of("bua sang", "an sang", "sang nay", "sang mai"),
			"LUNCH", List.of("bua trua", "an trua", "trua nay", "trua mai"),
			"DINNER", List.of("bua toi", "an toi", "toi nay", "toi mai"),
			"SNACK", List.of("bua phu", "an vat"));

	/**
	 * Câu chỉ nói tới vài bữa ("sáng mai ăn gì") thì chỉ nhận món cho các bữa đó. Eval 12-30 M05: câu dặn không đủ, mô
	 * hình lên cả ngày. Đang sửa thẻ chờ của cuộc này thì bỏ qua: mô hình gửi lại cả thẻ, mọi bữa.
	 */
	private void checkAskedMeals(List<PlanDay> days) {
		Set<String> asked = askedMeals();
		if (days == null || asked.isEmpty() || pendingHere(currentUser.id()).isPresent()) {
			return;
		}
		for (PlanDay d : days) {
			for (PlanMeal m : d.meals() == null ? List.<PlanMeal>of() : d.meals()) {
				if (m.foods() != null && !m.foods().isEmpty() && !asked.contains(m.meal())) {
					throw new IllegalArgumentException("Người dùng chỉ hỏi bữa " + String.join(", ", asked)
							+ ": chỉ gửi món cho bữa đó, bỏ bữa " + m.meal());
				}
			}
		}
	}

	/** Đổi đầu vào của model sang kiểu của nutrition; id hay ngày sai dạng thì câu tiếng Việt cho model sửa. */
	private MealPlanRequest draftOf(List<PlanDay> days, MealPlanResponse pending, MealPlanResponse base) {
		if (days == null) {
			return new MealPlanRequest(List.of());
		}
		Map<UUID, BigDecimal> pendingSweets = pendingSweets(pending);
		Set<String> asked = askedMeals();
		// Món trên thẻ đang sửa và khẩu phần của nó, theo "ngày bữa".
		Map<String, Map<UUID, BigDecimal>> onCard = new HashMap<>();
		if (base != null) {
			base.days().forEach(d -> d.added().forEach(l -> onCard
					.computeIfAbsent(d.date() + " " + l.meal(), k -> new HashMap<>()).put(l.foodId(), l.servings())));
		}
		return new MealPlanRequest(days.stream().map(d -> new MealPlanRequest.DayRequest(planDate(d.date()),
				// Câu nói rõ bữa nào thì bữa rỗng khác không phải xin ghép.
				d.meals() == null ? List.of() : d.meals().stream()
						.filter(m -> !Boolean.TRUE.equals(m.clear()))
						.filter(m -> m.foods() != null && !m.foods().isEmpty() || asked.isEmpty() || asked.contains(m.meal()))
						.map(m -> mealOf(d, m, onCard, pendingSweets))
						.toList(),
				d.drop() == null ? List.of() : d.drop().stream().map(x -> id(x, "dòng")).toList()))
				.toList());
	}

	/**
	 * Bữa không đổi so với thẻ đang sửa thì giữ nguyên khẩu phần, kẻo món người dùng gọi tên ở lượt trước bị tính lại
	 * hay bị bỏ (soát 01-01). Bữa phụ thì món còn lại luôn giữ.
	 */
	private MealPlanRequest.MealRequest mealOf(PlanDay d, PlanMeal m, Map<String, Map<UUID, BigDecimal>> onCard,
			Map<UUID, BigDecimal> pendingSweets) {
		List<PlanFood> list = m.foods() == null ? List.of() : m.foods();
		List<UUID> ids = list.stream().map(f -> id(f.foodId(), "món")).toList();
		Map<UUID, BigDecimal> card = onCard.getOrDefault(planDate(d.date()) + " " + m.meal(), Map.of());
		boolean keep = "SNACK".equals(m.meal()) || card.keySet().equals(new HashSet<>(ids));
		return new MealPlanRequest.MealRequest(m.meal(), java.util.stream.IntStream.range(0, list.size()).mapToObj(i -> {
			// Số câu này nói thắng khẩu phần trên thẻ chờ: "cho mình 2 ly trà sữa" (soát 12-31 vòng 2).
			UUID foodId = ids.get(i);
			BigDecimal fixed = fixedServings(list.get(i), foodId);
			if (fixed == null && keep) {
				fixed = card.get(foodId);
			}
			return new MealPlanRequest.ItemRequest(foodId, fixed != null ? fixed : pendingSweets.get(foodId));
		}).toList());
	}

	/**
	 * Đồ ngọt trong thẻ đang chờ và khẩu phần trên thẻ. Đồ ngọt chỉ vào thẻ khi người dùng gọi tên, nên có ở thẻ chờ là
	 * món họ xin ở lượt trước: lượt này sửa bữa khác ("đổi bữa trưa sang cơm gà") thì giữ, không bắt bỏ (soát 12-31).
	 */
	private Map<UUID, BigDecimal> pendingSweets(MealPlanResponse pending) {
		// Thẻ đang lên lại có thể là thẻ vừa dựng trong lượt, chưa lưu, có đồ ngọt người dùng vừa xin (soát 12-31).
		List<MealPlanResponse.LineResponse> lines = Stream.of(pending, toolCallLog.redoCard())
				.filter(java.util.Objects::nonNull).flatMap(p -> p.days().stream()).flatMap(d -> d.added().stream())
				.toList();
		Set<UUID> sweet = lines.isEmpty() ? Set.of()
				: foods.activeSweets(lines.stream().map(MealPlanResponse.LineResponse::foodId).collect(Collectors.toSet()));
		Map<UUID, BigDecimal> sweets = new HashMap<>();
		lines.stream().filter(l -> sweet.contains(l.foodId()))
				.forEach(l -> sweets.putIfAbsent(l.foodId(), l.servings()));
		return sweets;
	}

	/**
	 * Khẩu phần giữ nguyên, hay null để code tính. Kiểm UI 12-29: model đánh dấu named mọi món nó tự chọn, nên code
	 * tự xét theo câu người dùng: số khẩu phần phải có trong câu ("thêm 2 quả trứng"), không có số thì tên món phải có
	 * trong câu ("thêm trà sữa", 1 phần). Số 1 thì phải kèm chữ đầu tên món ("thêm 1 quả trứng" là Trứng gà luộc): tin
	 * số 1 đứng riêng thì "lên thực đơn 1 tuần" khoá 1 phần cho mọi món, thẻ lại thiếu calo. ponytail: "thêm trứng"
	 * không kèm số thì không khớp "Trứng gà luộc".
	 */
	private BigDecimal fixedServings(PlanFood f, UUID foodId) {
		String q = toolCallLog.question();
		if (!Boolean.TRUE.equals(f.named()) || q == null) {
			return null;
		}
		if (f.servings() != null && f.servings() != 1) {
			return saysNumber(q, f.servings()) ? servingsOf(f.servings()) : null;
		}
		try {
			String nameVi = foods.findActive(foodId).getNameVi();
			boolean named = namedIn(nameVi, q) || (saysNumber(q, 1) && FoodTerms.blocks(nameVi.split("\\s+")[0], q));
			return named ? BigDecimal.ONE : null;
		} catch (RuntimeException e) {
			return null; // món đã tắt: proposeMealPlan báo lỗi ở bước kiểm
		}
	}

	/**
	 * Câu gọi tên món: hai từ đầu tên, có dấu hay không dấu ("them tra sua" là Trà sữa trân châu); tên một từ có gạch
	 * nối thì phần trước gạch ("coca" là Coca-Cola). Tên một từ có dấu chỉ so có dấu: "bơ" bỏ dấu trùng "bò".
	 */
	static boolean namedIn(String nameVi, String q) {
		String[] name = nameVi.split("\\s+");
		if (name.length > 1) {
			String head = name[0] + " " + name[1];
			return FoodTerms.blocks(head, q) || FoodTerms.blocks(FoodService.fold(head), q);
		}
		String[] parts = name[0].split("-");
		return FoodTerms.blocks(name[0], q) || (parts.length > 1 && FoodTerms.blocks(parts[0], q));
	}

	private static final Map<String, Double> NUMBER_WORDS = Map.of("một", 1.0, "hai", 2.0, "ba", 3.0, "bốn", 4.0,
			"năm", 5.0, "nửa", 0.5);

	/** Câu có số đó không, viết bằng chữ số ("2", "1,5") hay bằng chữ ("hai"). */
	static boolean saysNumber(String question, double n) {
		for (String w : question.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N},.]+")) {
			Double v = NUMBER_WORDS.get(w);
			if (v == null) {
				try {
					v = Double.parseDouble(w.replace(',', '.'));
				} catch (NumberFormatException e) {
					continue;
				}
			}
			if (v == n) {
				return true;
			}
		}
		return false;
	}

	private static LocalDate planDate(String s) {
		try {
			return s == null ? null : LocalDate.parse(s.strip());
		} catch (DateTimeParseException e) {
			throw new IllegalArgumentException("Ngày " + s + " sai dạng, dùng yyyy-MM-dd");
		}
	}

	/** Các bữa câu hỏi nói tới; câu không nói bữa nào hay không có câu hỏi thì rỗng. */
	private Set<String> askedMeals() {
		String q = toolCallLog.question();
		Set<String> asked = new TreeSet<>();
		if (q == null) {
			return asked;
		}
		// "mỗi bữa tối đa hai món" không phải bữa tối.
		String text = q.replaceAll("(?iu)tối đa|toi da", " ");
		MEAL_WORDS.forEach((meal, words) -> {
			if (FoodTerms.blocksAny(words, text)) {
				asked.add(meal);
			}
		});
		return asked;
	}

	/**
	 * Người dùng 12-31: "lên plan dinh dưỡng cả tuần cho tôi" mà mô hình lúc lên một ngày, lúc bốn ngày (hiểu là tới Chủ
	 * nhật). Câu có "tuần" hay "7 ngày" mà không nói một ngày cụ thể ("thứ Ba tuần này") thì app chốt 7 ngày liền nhau,
	 * như design-dinh-duong-v1 §7.3.
	 */
	private boolean weekAsked() {
		String q = toolCallLog.question();
		return q != null && (FoodTerms.blocksAny(WHOLE_WEEK_WORDS, q)
				|| FoodTerms.blocksAny(WEEK_WORDS, q) && !FoodTerms.blocksAny(ONE_DAY_WORDS, q));
	}

	private void checkWeek(List<PlanDay> days) {
		if (!weekAsked() || days == null) {
			return;
		}
		TreeSet<LocalDate> dates = new TreeSet<>();
		days.forEach(d -> {
			LocalDate date = dateOrNull(d.date());
			if (date != null) {
				dates.add(date);
			}
		});
		if (dates.size() < WEEK_DAYS) {
			LocalDate first = dates.isEmpty() ? LocalDate.now() : dates.first();
			// "lên bữa sáng cho cả tuần": đòi mọi bữa thì checkAskedMeals lại chặn, tốn lượt gửi.
			Set<String> asked = askedMeals();
			String meals = asked.isEmpty() ? "các bữa trong meals" : "bữa " + String.join(", ", asked);
			// Nêu từng ngày thiếu: chỉ nêu khoảng ngày thì mô hình gửi lại y nguyên tới lúc dừng (eval 12-31 vòng 6).
			List<String> missing = first.datesUntil(first.plusDays(WEEK_DAYS)).filter(x -> !dates.contains(x))
					.map(LocalDate::toString).toList();
			// partial: trợ lý giữ các ngày đã gửi, mô hình chỉ gửi thêm ngày còn thiếu.
			throw new MealPlanInvalidException("Người dùng xin cả tuần: thẻ phải đủ " + WEEK_DAYS + " ngày liền nhau, từ "
					+ first + " đến " + first.plusDays(WEEK_DAYS - 1) + ", còn thiếu ngày " + String.join(", ", missing)
					+ ". Chỉ gửi các ngày đó, mỗi ngày đủ " + meals + "; app giữ các ngày đã gửi.", true);
		}
	}

	/** Thẻ lên lại sau khi ghi Không ăn, Dị ứng phải đủ các ngày của thẻ cũ còn từ hôm nay. */
	private void checkRedoDays(List<PlanDay> days) {
		List<LocalDate> redo = toolCallLog.redoDays();
		if (redo == null || redo.isEmpty() || days == null) {
			return;
		}
		Set<LocalDate> sent = new HashSet<>();
		days.forEach(d -> {
			LocalDate date = dateOrNull(d.date());
			if (date != null) {
				sent.add(date);
			}
		});
		// Có ngày ngoài thẻ cũ là người dùng xin ngày khác ("lên tuần sau"), không phải lên lại thẻ đó (soát 12-31).
		if (sent.stream().anyMatch(d -> d.isBefore(redo.get(0)) || d.isAfter(redo.get(redo.size() - 1)))) {
			toolCallLog.setRedoDays(null);
			return;
		}
		List<String> missing = redo.stream().filter(d -> !sent.contains(d)).map(LocalDate::toString).toList();
		if (!missing.isEmpty()) {
			throw new MealPlanInvalidException("Thẻ đang chờ có các ngày từ " + redo.get(0) + " đến "
					+ redo.get(redo.size() - 1) + ": thẻ lên lại phải đủ các ngày đó, còn thiếu ngày "
					+ String.join(", ", missing) + ". Chỉ gửi các ngày đó, đủ các bữa, không món dính mục vừa ghi; app giữ "
					+ "các ngày đã gửi.", true);
		}
	}

	/**
	 * Code ghép món dựa vào đây (design-ghep-bua-v1). Xin cả ngày (code ghép cả bữa mô hình quên gửi): câu không nêu
	 * bữa, ngày có món trợ lý tự chọn (hay xin cả tuần), không phải đang sửa một phần thẻ chờ. Người dùng 12-31: thẻ
	 * ngày 31/12 chỉ 810 trên 3.020 calo mà vẫn mời đồng ý. Món người dùng vừa bỏ khỏi thẻ chờ thì không ghép lại vào
	 * đúng bữa đó.
	 */
	private MealPlanService.Fill fillOf(MealPlanRequest draft, MealPlanResponse card, boolean edited) {
		Set<LocalDate> wholeDays = new java.util.HashSet<>();
		if (toolCallLog.question() != null && askedMeals().isEmpty()) {
			// Đang sửa thẻ thì chữ "tuần" không phải xin cả tuần mới.
			boolean week = weekAsked() && !edited;
			// Các bữa có món của từng ngày trên thẻ đang chờ.
			Map<LocalDate, Set<String>> pending = new HashMap<>();
			if (!week && card != null) {
				card.days().forEach(d -> Stream.concat(d.kept().stream(), d.added().stream())
						.forEach(l -> pending.computeIfAbsent(d.date(), k -> new HashSet<>()).add(l.meal())));
			}
			// Cả tuần mà không gửi món nào là chỉ bỏ dòng ("bỏ trà sữa trong tuần này"): không ghép.
			week = week && draft.days().stream().flatMap(d -> d.meals().stream()).anyMatch(m -> !m.foods().isEmpty());
			for (MealPlanRequest.DayRequest d : draft.days()) {
				boolean chosen = d.meals().stream().flatMap(m -> m.foods().stream()).anyMatch(i -> i.fixedServings() == null);
				boolean partOfPending = d.date() != null && pending.containsKey(d.date())
						&& d.meals().stream().allMatch(m -> pending.get(d.date()).contains(m.meal()));
				// Mô hình quên edit mà chỉ gửi bữa đổi: các bữa còn lại của ngày trên thẻ không được mất.
				boolean lost = !edited && card != null && card.days().stream().filter(x -> x.date().equals(d.date()))
						.flatMap(x -> x.added().stream())
						.anyMatch(l -> d.meals().stream().noneMatch(m -> m.meal().equals(l.meal())));
				if (d.date() != null && (week || chosen) && (!partOfPending || lost)) {
					wholeDays.add(d.date());
				}
			}
		}
		// Món của thẻ đang chờ (hay thẻ vừa bỏ để lên lại), theo "ngày bữa".
		Map<String, Set<UUID>> shown = new HashMap<>();
		Stream.of(card, toolCallLog.redoCard()).filter(java.util.Objects::nonNull)
				.forEach(p -> p.days().forEach(d -> d.added().forEach(l -> shown
						.computeIfAbsent(d.date() + " " + l.meal(), k -> new java.util.HashSet<>()).add(l.foodId()))));
		Map<String, Set<UUID>> dropped = new HashMap<>();
		Set<String> same = new java.util.HashSet<>();
		draft.days().forEach(d -> d.meals().forEach(m -> {
			String key = d.date() + " " + m.meal();
			Set<UUID> before = shown.get(key);
			if (before == null) {
				return;
			}
			Set<UUID> now = m.foods().stream().map(MealPlanRequest.ItemRequest::foodId)
					.collect(java.util.stream.Collectors.toSet());
			if (now.equals(before)) {
				same.add(key);
			} else {
				dropped.put(key, before.stream().filter(id -> !now.contains(id))
						.collect(java.util.stream.Collectors.toSet()));
			}
		}));
		return new MealPlanService.Fill(wholeDays, dropped, same);
	}

	private static LocalDate dateOrNull(String s) {
		try {
			return s == null || s.isBlank() ? null : LocalDate.parse(s.strip());
		} catch (DateTimeParseException e) {
			return null;
		}
	}

	private UUID id(String code, String what) {
		UUID id = code == null ? null : toolCallLog.idOf(code.strip().toUpperCase(Locale.ROOT));
		if (id == null) {
			throw new IllegalArgumentException("Mã " + what + " " + code + " không có, gọi mealPlanContext rồi dùng mã "
					+ "trong đó");
		}
		return id;
	}

	/**
	 * Số khẩu phần do người tập nói (model chỉ chép lại), đưa về bước 0,5 trong 0,5–10 như thực đơn. Không nói hay số
	 * vô lý thì 1: người tập chỉnh trên thẻ.
	 */
	static BigDecimal servingsOf(Double servings) {
		if (servings == null || servings.isNaN() || servings < 0.25 || servings > 10) {
			return BigDecimal.ONE;
		}
		return BigDecimal.valueOf(servings * 2).setScale(0, RoundingMode.HALF_UP).divide(BigDecimal.TWO)
				.max(new BigDecimal("0.5"));
	}
}
