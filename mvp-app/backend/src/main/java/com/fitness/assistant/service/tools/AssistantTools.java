package com.fitness.assistant.service.tools;

import com.fitness.assistant.dto.CardResponse;
import com.fitness.assistant.dto.ExerciseCardResponse;
import com.fitness.assistant.service.CardService;
import com.fitness.assistant.service.FormCheckFacts;
import com.fitness.assistant.service.MealImpactText;
import com.fitness.common.CurrentUser;
import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.nutrition.dto.MealImpactResponse;
import com.fitness.nutrition.entity.Food;
import com.fitness.nutrition.service.FoodService;
import com.fitness.nutrition.service.MealImpactService;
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
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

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

	public AssistantTools(
			CurrentUser currentUser, ProgramRepository programs, ScheduledWorkoutRepository scheduledWorkouts,
			ScheduledExerciseRepository scheduledExercises, ExerciseRepository exercises,
			LoadDecisionRepository loadDecisions, ProgressService progressService, ToolCallLog toolCallLog,
			CardService cards, FormCheckFacts formCheckFacts, ReviewService reviews,
			VideoReviewRequestRepository reviewRequests, FoodService foods, MealImpactService impacts) {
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
