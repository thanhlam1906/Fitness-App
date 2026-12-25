package com.fitness.program.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.content.repository.ProgramTemplateRepository;
import com.fitness.program.dto.CreateCustomProgramRequest;
import com.fitness.program.dto.ScheduleResponse;
import com.fitness.program.dto.ScheduledExerciseResponse;
import com.fitness.program.dto.ScheduledWorkoutResponse;
import com.fitness.program.dto.SubstituteRequest;
import com.fitness.program.entity.LoadDecision;
import com.fitness.program.repository.LoadDecisionRepository;
import com.fitness.program.service.ProgramService;
import com.fitness.support.PostgresIntegrationTest;
import com.fitness.workout.dto.FinishSessionRequest;
import com.fitness.workout.dto.SessionResponse;
import com.fitness.workout.dto.SetLogRequest;
import com.fitness.workout.dto.StartSessionRequest;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

/**
 * Lịch đã hết thì xếp thêm 4 tuần vào chính chương trình đó. Backend dùng LocalDate.now() nên ngày trong test tính theo
 * hôm nay.
 */
class ProgramContinueIntegrationTest extends PostgresIntegrationTest {

	private static final String SQUAT = "barbell-back-squat";

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private ProgramService programService;
	@Autowired
	private ProgramTemplateRepository templates;
	@Autowired
	private ExerciseRepository exercises;
	@Autowired
	private LoadDecisionRepository loadDecisions;

	// Không static, cùng lý do với ProgramEditIntegrationTest: phải tính sau khi context đã đặt giờ VN.
	private final LocalDate TODAY = LocalDate.now();

	@Test
	void template_keepsCycleOrderTrainingDaysAndHistory() {
		var user = newAuthedUser(Role.USER);
		// Chu kỳ Đẩy, Kéo, Chân, tập 4 buổi mỗi tuần: buổi thứ 16 là Đẩy nên buổi mới đầu tiên phải là Kéo.
		UUID programId = create(user.userId(), "gym-push-pull-legs", Map.of(), TODAY.minusDays(28), 0, 1, 3, 5);
		List<ScheduledWorkoutResponse> before = schedule(user.headers()).workouts();
		assertThat(before).hasSize(16);

		assertThat(continueProgram(user.headers())).isEqualTo(HttpStatus.NO_CONTENT);

		ScheduleResponse after = schedule(user.headers());
		assertThat(after.programId()).isEqualTo(programId);
		assertThat(after.workouts().subList(0, 16)).isEqualTo(before);
		List<ScheduledWorkoutResponse> added = after.workouts().subList(16, after.workouts().size());
		assertThat(added).hasSize(16);
		assertThat(added).extracting(ScheduledWorkoutResponse::scheduledOn)
				.startsWith(TODAY, TODAY.plusDays(1), TODAY.plusDays(3), TODAY.plusDays(5), TODAY.plusDays(7));
		assertThat(added).extracting(ScheduledWorkoutResponse::label).startsWith("Kéo", "Chân", "Đẩy", "Kéo");
		assertThat(added).extracting(ScheduledWorkoutResponse::weekIndex).startsWith(5, 5, 5, 5, 6).endsWith(8);
		assertThat(targets(added.get(0))).isEqualTo(targets(before.get(13)));
	}

	@Test
	void loads_includeChangesDecidedAfterTheLastWorkouts() {
		var user = newAuthedUser(Role.USER);
		// A, B xen kẽ, squat có ở cả hai. Buổi cuối là hôm nay.
		create(user.userId(), "full-body-3x", Map.of(SQUAT, 60.0, "overhead-press", 30.0), TODAY.minusDays(25), 0, 2, 4);
		// A đủ rep: 60 lên 62,5, ghi được vào buổi B sau nó. B đủ rep: lên 65, không còn buổi nào sau để ghi.
		finishWithAllSquatReps(user.headers(), schedule(user.headers()).workouts().get(10));
		finishWithAllSquatReps(user.headers(), schedule(user.headers()).workouts().get(11));

		continueProgram(user.headers());

		List<ScheduledWorkoutResponse> added = addedAfter(user.headers(), TODAY);
		assertThat(added).hasSize(12);
		assertThat(added.get(0).scheduledOn()).isEqualTo(TODAY.plusDays(3));
		assertThat(added).allSatisfy(w -> assertThat(exercise(w, SQUAT).targetLoadKg()).isEqualByComparingTo("65"));
		assertThat(exercise(added.get(0), "overhead-press").targetLoadKg()).isEqualByComparingTo("30");
	}

	@Test
	void swapForOneWorkout_isUndone_swapForPain_isKept() {
		var user = newAuthedUser(Role.USER);
		UUID programId = create(user.userId(), "full-body-3x", Map.of("overhead-press", 30.0, "bent-over-row", 40.0),
				TODAY.minusDays(28), 0, 2, 4);
		ScheduledWorkoutResponse lastA = schedule(user.headers()).workouts().get(10);
		substitute(user.headers(), exercise(lastA, "overhead-press"), "lateral-raise");
		loadDecisions.save(new LoadDecision(user.userId(), programId, slug("bent-over-row"), lastA.scheduledOn(),
				"SUBSTITUTE", null, "PAIN_REPEATED", "{}", "Báo đau lặp lại tuần thứ hai → đề xuất bài thay thế"));
		substitute(user.headers(), exercise(lastA, "bent-over-row"), "one-arm-row");

		continueProgram(user.headers());

		ScheduledWorkoutResponse newA = addedAfter(user.headers(), TODAY.minusDays(1)).get(0);
		assertThat(newA.label()).isEqualTo("A");
		assertThat(newA.exercises()).extracting(ScheduledExerciseResponse::exerciseSlug)
				.containsExactly(SQUAT, "overhead-press", "one-arm-row");
		assertThat(exercise(newA, "overhead-press").targetLoadKg()).isEqualByComparingTo("30");
	}

	/** Đổi bài gây đau ở buổi cuối (B): buổi A mới cũng hết bài đó, trừ khi A đã có sẵn bài thay. */
	@ParameterizedTest
	@CsvSource({"goblet-squat, goblet-squat", "overhead-press, " + SQUAT})
	void swapForPainInTheLastWorkout_reachesTheOtherWorkouts(String replacement, String firstOfNewA) {
		var user = newAuthedUser(Role.USER);
		UUID programId = create(user.userId(), "full-body-3x", Map.of(), TODAY.minusDays(28), 0, 2, 4);
		List<ScheduledWorkoutResponse> past = schedule(user.headers()).workouts();
		loadDecisions.save(new LoadDecision(user.userId(), programId, slug(SQUAT), past.get(10).scheduledOn(),
				"SUBSTITUTE", null, "PAIN_REPEATED", "{}", "Báo đau lặp lại tuần thứ hai → đề xuất bài thay thế"));
		substitute(user.headers(), exercise(past.get(11), SQUAT), replacement);

		continueProgram(user.headers());

		ScheduledWorkoutResponse newA = addedAfter(user.headers(), TODAY.minusDays(1)).get(0);
		assertThat(newA.label()).isEqualTo("A");
		assertThat(newA.exercises()).extracting(ScheduledExerciseResponse::exerciseSlug)
				.containsExactly(firstOfNewA, "overhead-press", "bent-over-row");
	}

	@Test
	void swapForOneWorkout_returnsToTheLoadOfThatWeekday() {
		var user = newAuthedUser(Role.USER);
		// Hai tuần, đổi squat ở buổi Nặng cuối. Buổi Nhẹ gần hơn, nhưng 70 kg không phải mức của buổi Nặng.
		programService.createCustomProgram(user.userId(), new CreateCustomProgramRequest(TODAY.minusDays(17), 2, List.of(
				squatDay(TODAY.minusDays(9), "Nặng", 100.0), squatDay(TODAY.minusDays(7), "Nhẹ", 70.0))));
		substitute(user.headers(), exercise(schedule(user.headers()).workouts().get(2), SQUAT), "goblet-squat");

		continueProgram(user.headers());

		ScheduledWorkoutResponse heavy = addedAfter(user.headers(), TODAY.minusDays(1)).get(1);
		assertThat(heavy.label()).isEqualTo("Nặng");
		assertThat(exercise(heavy, SQUAT).targetLoadKg()).isEqualByComparingTo("100");
	}

	@Test
	void swapInTheOnlyWorkout_returnsToTheOriginalExercise_withoutLoad() {
		var user = newAuthedUser(Role.USER);
		// Một tuần một buổi: bài gốc không còn dòng nào để chép, mức tạ để trống cho người tập nhập.
		programService.createCustomProgram(user.userId(), new CreateCustomProgramRequest(
				TODAY.minusDays(8), 1, List.of(squatDay(TODAY.minusDays(7), "Nặng", 100.0))));
		substitute(user.headers(), exercise(schedule(user.headers()).workouts().get(0), SQUAT), "goblet-squat");

		continueProgram(user.headers());

		assertThat(addedAfter(user.headers(), TODAY.minusDays(1))).hasSize(4)
				.allSatisfy(w -> assertThat(exercise(w, SQUAT).targetLoadKg()).isNull());
	}

	@Test
	void customProgram_eachWeekdayKeepsItsOwnWorkout() {
		var user = newAuthedUser(Role.USER);
		// Một tuần, hết từ 4 ngày trước: buổi cuối trùng thứ với hôm nay, nên hôm nay lặp lại đúng buổi đó chứ không phải buổi kia.
		programService.createCustomProgram(user.userId(), new CreateCustomProgramRequest(TODAY.minusDays(10), 1, List.of(
				squatDay(TODAY.minusDays(9), "Nặng", 100.0), squatDay(TODAY.minusDays(7), "Nhẹ", 70.0))));

		continueProgram(user.headers());

		List<ScheduledWorkoutResponse> added = addedAfter(user.headers(), TODAY.minusDays(1));
		assertThat(added).hasSize(8);
		assertThat(added).extracting(ScheduledWorkoutResponse::scheduledOn).startsWith(TODAY, TODAY.plusDays(5));
		assertThat(added).extracting(ScheduledWorkoutResponse::label).startsWith("Nhẹ", "Nặng", "Nhẹ", "Nặng");
		assertThat(exercise(added.get(0), SQUAT).targetLoadKg()).isEqualByComparingTo("70");
		assertThat(exercise(added.get(1), SQUAT).targetLoadKg()).isEqualByComparingTo("100");
	}

	@Test
	void withoutProgram_returns404_withWorkoutsLeft_addsNothing() {
		var user = newAuthedUser(Role.USER);
		assertThat(continueProgram(user.headers())).isEqualTo(HttpStatus.NOT_FOUND);

		// Buổi cuối là hôm nay, chưa tập.
		create(user.userId(), "full-body-3x", Map.of(), TODAY.minusDays(25), 0, 2, 4);

		assertThat(continueProgram(user.headers())).isEqualTo(HttpStatus.NO_CONTENT);
		assertThat(schedule(user.headers()).workouts()).hasSize(12);
	}

	// ---- trợ giúp ----

	/** Chương trình mẫu 4 tuần, mỗi tuần tập các ngày cách ngày bắt đầu đúng những khoảng đã cho. */
	private UUID create(UUID userId, String template, Map<String, Double> loads, LocalDate start, int... offsets) {
		Set<DayOfWeek> restDays = EnumSet.allOf(DayOfWeek.class);
		for (int offset : offsets) {
			restDays.remove(start.plusDays(offset).getDayOfWeek());
		}
		return programService.createProgram(
				userId, templates.findBySlug(template).orElseThrow().getId(), loads, restDays, start);
	}

	private CreateCustomProgramRequest.CustomDayRequest squatDay(LocalDate date, String label, double loadKg) {
		return new CreateCustomProgramRequest.CustomDayRequest(date.getDayOfWeek().getValue(), label, List.of(
				new CreateCustomProgramRequest.CustomExerciseRequest(slug(SQUAT), 3, 5, 5, loadKg, 90)));
	}

	private void finishWithAllSquatReps(HttpHeaders headers, ScheduledWorkoutResponse workout) {
		UUID sessionId = rest.exchange("/api/v1/sessions", HttpMethod.POST,
				new HttpEntity<>(new StartSessionRequest(workout.id()), headers), SessionResponse.class).getBody().id();
		ScheduledExerciseResponse squat = exercise(workout, SQUAT);
		for (short set = 1; set <= squat.targetSets(); set++) {
			rest.exchange("/api/v1/sessions/" + sessionId + "/sets", HttpMethod.POST,
					new HttpEntity<>(new SetLogRequest(squat.exerciseId(), set, (short) squat.targetReps(),
							(short) squat.targetReps(), squat.targetLoadKg(), null, false, null), headers), String.class);
		}
		rest.exchange("/api/v1/sessions/" + sessionId + "/finish", HttpMethod.POST,
				new HttpEntity<>(new FinishSessionRequest(List.of(), null), headers), String.class);
	}

	private void substitute(HttpHeaders headers, ScheduledExerciseResponse row, String replacement) {
		assertThat(rest.exchange("/api/v1/schedule/exercises/" + row.id() + "/substitute", HttpMethod.POST,
				new HttpEntity<>(new SubstituteRequest(slug(replacement)), headers), String.class).getStatusCode())
				.isEqualTo(HttpStatus.OK);
	}

	private HttpStatus continueProgram(HttpHeaders headers) {
		return (HttpStatus) rest.exchange("/api/v1/schedule/continue", HttpMethod.POST,
				new HttpEntity<>(headers), String.class).getStatusCode();
	}

	private ScheduleResponse schedule(HttpHeaders headers) {
		return rest.exchange("/api/v1/schedule", HttpMethod.GET, new HttpEntity<>(headers), ScheduleResponse.class)
				.getBody();
	}

	private List<ScheduledWorkoutResponse> addedAfter(HttpHeaders headers, LocalDate date) {
		return schedule(headers).workouts().stream().filter(w -> w.scheduledOn().isAfter(date)).toList();
	}

	private UUID slug(String slug) {
		return exercises.findBySlug(slug).orElseThrow().getId();
	}

	private static ScheduledExerciseResponse exercise(ScheduledWorkoutResponse workout, String slug) {
		return workout.exercises().stream().filter(e -> e.exerciseSlug().equals(slug)).findFirst().orElseThrow();
	}

	/** Bài, thứ tự, set, rep, nghỉ: thứ phải giống hệt buổi cũ. */
	private static List<String> targets(ScheduledWorkoutResponse workout) {
		return workout.exercises().stream().map(e -> String.join(" ", e.exerciseSlug(), "" + e.orderIndex(),
				"" + e.targetSets(), "" + e.targetReps(), "" + e.targetRepsMax(), "" + e.restSeconds())).toList();
	}
}
