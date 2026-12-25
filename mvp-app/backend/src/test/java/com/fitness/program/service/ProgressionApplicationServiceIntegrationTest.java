package com.fitness.program.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.content.dto.ExerciseResponse;
import com.fitness.content.entity.ProgramTemplate;
import com.fitness.content.repository.ProgramTemplateRepository;
import com.fitness.program.dto.ScheduleResponse;
import com.fitness.program.dto.ScheduledExerciseResponse;
import com.fitness.program.dto.ScheduledWorkoutResponse;
import com.fitness.support.PostgresIntegrationTest;
import com.fitness.workout.dto.FinishSessionRequest;
import com.fitness.workout.dto.SessionResponse;
import com.fitness.workout.dto.SetLogRequest;
import com.fitness.workout.dto.SetLogResponse;
import com.fitness.workout.dto.StartSessionRequest;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.web.server.ResponseStatusException;

/**
 * content-seed-v1.md §8 — hai bài kiểm tra bắt buộc phải qua trước khi coi
 * bộ seed (và giờ là engine wiring) chạy thật. Đánh giá theo TỪNG BUỔI, verify
 * bằng đúng đường người dùng thật đi qua (API), không gọi thẳng service nội bộ.
 */
class ProgressionApplicationServiceIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private ProgramTemplateRepository templateRepository;
	@Autowired
	private com.fitness.program.service.ProgramService programService;

	private static final LocalDate A_MONDAY =
			LocalDate.of(2026, 9, 7).with(TemporalAdjusters.nextOrSame(DayOfWeek.MONDAY));

	@Test
	void linearProgression_allSetsMet_increasesLoadForFutureOccurrences() {
		var user = newAuthedUser(Role.USER);
		ProgramTemplate template = templateRepository.findAll().stream()
				.filter(t -> t.getSlug().equals("full-body-3x")).findFirst().orElseThrow();
		programService.createProgram(
				user.userId(), template.getId(), Map.of("barbell-back-squat", 60.0),
				Set.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY), A_MONDAY);

		ScheduleResponse before = getSchedule(user.headers());
		ScheduledWorkoutResponse dayA = before.workouts().get(0); // Monday, label "A", squat 3x5 @ 60kg
		ScheduledExerciseResponse squatBefore = findSquat(dayA);
		assertThat(squatBefore.targetLoadKg()).isEqualByComparingTo(new BigDecimal("60.00"));

		SessionResponse session = rest.exchange("/api/v1/sessions", HttpMethod.POST,
				new HttpEntity<>(new StartSessionRequest(dayA.id()), user.headers()), SessionResponse.class)
				.getBody();
		logSet(user.headers(), session.id(), squatBefore, 1, 5);
		logSet(user.headers(), session.id(), squatBefore, 2, 5);
		logSet(user.headers(), session.id(), squatBefore, 3, 5);
		rest.exchange("/api/v1/sessions/" + session.id() + "/finish", HttpMethod.POST,
				new HttpEntity<>(new FinishSessionRequest(List.of(), null), user.headers()), SessionResponse.class);

		ScheduleResponse after = getSchedule(user.headers());
		// Day B (thứ 3, ngày kế) và mọi lần squat xuất hiện sau đó phải lên 62.5kg
		ScheduledExerciseResponse squatDayB = findSquat(after.workouts().get(1));
		assertThat(squatDayB.targetLoadKg()).isEqualByComparingTo(new BigDecimal("62.50"));
		assertThat(squatDayB.loadDecision().messageVi()).contains("tăng tải");
	}

	@Test
	void doubleProgression_missedFloor_holdsNotDeloadsOnFirstMiss() {
		var user = newAuthedUser(Role.USER);
		ProgramTemplate template = templateRepository.findAll().stream()
				.filter(t -> t.getSlug().equals("upper-lower-4x")).findFirst().orElseThrow();
		programService.createProgram(
				user.userId(), template.getId(), Map.of("barbell-back-squat", 80.0),
				Set.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY), A_MONDAY);

		ScheduleResponse before = getSchedule(user.headers());
		// order: Trên A (T2), Dưới A (T3, squat 4x6-8), Trên B (T4), Dưới B (T5, squat 3x8-10)
		ScheduledWorkoutResponse duoiA = before.workouts().get(1);
		ScheduledExerciseResponse squat = findSquat(duoiA);
		assertThat(squat.targetLoadKg()).isEqualByComparingTo(new BigDecimal("80.00"));

		SessionResponse session = rest.exchange("/api/v1/sessions", HttpMethod.POST,
				new HttpEntity<>(new StartSessionRequest(duoiA.id()), user.headers()), SessionResponse.class)
				.getBody();
		// target 6-8: chỉ đạt 5 rep (dưới sàn 6) ở set đầu — trượt thật, nhưng mới trượt LẦN ĐẦU nên chưa deload
		logSet(user.headers(), session.id(), squat, 1, 5);
		logSet(user.headers(), session.id(), squat, 2, 6);
		logSet(user.headers(), session.id(), squat, 3, 6);
		logSet(user.headers(), session.id(), squat, 4, 6);
		rest.exchange("/api/v1/sessions/" + session.id() + "/finish", HttpMethod.POST,
				new HttpEntity<>(new FinishSessionRequest(List.of(), null), user.headers()), SessionResponse.class);

		ScheduleResponse after = getSchedule(user.headers());
		ScheduledWorkoutResponse duoiBAfter = after.workouts().stream()
				.filter(w -> findSquatOrNull(w) != null && w.scheduledOn().isAfter(duoiA.scheduledOn()))
				.findFirst().orElseThrow();
		ScheduledExerciseResponse squatAfter = findSquat(duoiBAfter);
		// HOLD, không phải DOWN — 1 buổi trượt sàn chưa đủ để deload (cần lặp 2 buổi liên tiếp)
		assertThat(squatAfter.targetLoadKg()).isEqualByComparingTo(new BigDecimal("80.00"));
	}

	@Test
	void nguongCuaTemplate_duocEngineThatDoc() {
		// Cùng 4 set 5/6/6/6 như doubleProgression_missedFloor_holdsNotDeloadsOnFirstMiss: mặc định thì giữ 80 kg.
		// Template đặt fail_streak_to_deload = 1 → hụt rep lần đầu đã giảm: 80 × 0.9 = 72 → làm tròn 2.5 → 70.
		ProgramTemplate upperLower = templateRepository.findAll().stream()
				.filter(t -> t.getSlug().equals("upper-lower-4x")).findFirst().orElseThrow();
		ProgramTemplate strict = templateRepository.save(new ProgramTemplate(
				"ul-strict-" + UUID.randomUUID(), "UL test", null, (short) 4, (short) 4, new String[] {"BARBELL_RACK"},
				upperLower.getWeekStructure(),
				"{\"target_rpe\":8,\"increment_kg\":{\"barbell-back-squat\":2.5},\"deload_pct\":10,\"fail_streak_to_deload\":1}"));
		var user = newAuthedUser(Role.USER);
		programService.createProgram(user.userId(), strict.getId(), Map.of("barbell-back-squat", 80.0),
				Set.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY), A_MONDAY);

		ScheduledWorkoutResponse duoiA = getSchedule(user.headers()).workouts().get(1);
		ScheduledExerciseResponse squat = findSquat(duoiA);
		SessionResponse session = rest.exchange("/api/v1/sessions", HttpMethod.POST,
				new HttpEntity<>(new StartSessionRequest(duoiA.id()), user.headers()), SessionResponse.class).getBody();
		logSet(user.headers(), session.id(), squat, 1, 5);
		logSet(user.headers(), session.id(), squat, 2, 6);
		logSet(user.headers(), session.id(), squat, 3, 6);
		logSet(user.headers(), session.id(), squat, 4, 6);
		rest.exchange("/api/v1/sessions/" + session.id() + "/finish", HttpMethod.POST,
				new HttpEntity<>(new FinishSessionRequest(List.of(), null), user.headers()), SessionResponse.class);

		ScheduledExerciseResponse next = getSchedule(user.headers()).workouts().stream()
				.filter(w -> findSquatOrNull(w) != null && w.scheduledOn().isAfter(duoiA.scheduledOn()))
				.map(this::findSquat).findFirst().orElseThrow();
		assertThat(next.targetLoadKg()).isEqualByComparingTo(new BigDecimal("70.00"));
	}

	@Test
	void tapBuBuoiCu_duRepKhongKeoTutTaCacBuoiSau_nhungBaoDauThiVanGiam() {
		var user = newAuthedUser(Role.USER);
		ProgramTemplate template = templateRepository.findBySlug("full-body-3x").orElseThrow();
		programService.createProgram(user.userId(), template.getId(), Map.of("barbell-back-squat", 60.0),
				Set.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY), A_MONDAY);
		// Bỏ hai buổi đầu, tập buổi 3 và 4 đủ rep: 60, 62,5 rồi 65 từ buổi 5.
		finishAllReps(user.headers(), 2, List.of());
		finishAllReps(user.headers(), 3, List.of());
		assertThat(squatLoad(user.headers(), 4)).isEqualByComparingTo("65");

		// Tập bù buổi 1 ở 60 kg: mức sau khi tăng là 62,5, thấp hơn mức đang tập.
		finishAllReps(user.headers(), 0, List.of());
		assertThat(squatLoad(user.headers(), 4)).isEqualByComparingTo("65");

		finishAllReps(user.headers(), 1, List.of(new FinishSessionRequest.PainReportRequest("KNEE_L", (short) 3, null)));
		assertThat(squatLoad(user.headers(), 4)).isLessThan(new BigDecimal("60"));
	}

	private void finishAllReps(HttpHeaders headers, int index, List<FinishSessionRequest.PainReportRequest> pain) {
		ScheduledWorkoutResponse workout = getSchedule(headers).workouts().get(index);
		ScheduledExerciseResponse squat = findSquat(workout);
		UUID sessionId = rest.exchange("/api/v1/sessions", HttpMethod.POST,
				new HttpEntity<>(new StartSessionRequest(workout.id()), headers), SessionResponse.class).getBody().id();
		for (int set = 1; set <= squat.targetSets(); set++) {
			logSet(headers, sessionId, squat, set, squat.targetReps());
		}
		rest.exchange("/api/v1/sessions/" + sessionId + "/finish", HttpMethod.POST,
				new HttpEntity<>(new FinishSessionRequest(pain, null), headers), SessionResponse.class);
	}

	private BigDecimal squatLoad(HttpHeaders headers, int index) {
		return findSquat(getSchedule(headers).workouts().get(index)).targetLoadKg();
	}

	private ScheduleResponse getSchedule(HttpHeaders headers) {
		return rest.exchange("/api/v1/schedule", HttpMethod.GET, new HttpEntity<>(headers), ScheduleResponse.class)
				.getBody();
	}

	private void logSet(HttpHeaders headers, UUID sessionId, ScheduledExerciseResponse squat, int setIndex, int reps) {
		var req = new SetLogRequest(
				exerciseIdFor(headers, squat), (short) setIndex, (short) squat.targetReps(), (short) reps,
				squat.targetLoadKg(), null, false, null);
		rest.exchange("/api/v1/sessions/" + sessionId + "/sets", HttpMethod.POST,
				new HttpEntity<>(req, headers), SetLogResponse.class);
	}

	// ScheduledExerciseResponse không mang exercise_id thô (chỉ slug/tên) — tra lại qua GET /exercises theo slug.
	private UUID exerciseIdFor(HttpHeaders headers, ScheduledExerciseResponse squat) {
		var exercises = rest.exchange("/api/v1/exercises", HttpMethod.GET,
				new HttpEntity<>(headers), com.fitness.content.dto.ExerciseResponse[].class).getBody();
		return java.util.Arrays.stream(exercises)
				.filter(e -> e.slug().equals(squat.exerciseSlug()))
				.findFirst().orElseThrow(() -> new ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND))
				.id();
	}

	private ScheduledExerciseResponse findSquat(ScheduledWorkoutResponse workout) {
		return workout.exercises().stream()
				.filter(e -> e.exerciseSlug().equals("barbell-back-squat"))
				.findFirst().orElseThrow();
	}

	private ScheduledExerciseResponse findSquatOrNull(ScheduledWorkoutResponse workout) {
		return workout.exercises().stream()
				.filter(e -> e.exerciseSlug().equals("barbell-back-squat"))
				.findFirst().orElse(null);
	}
}
