package com.fitness.program.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.fitness.auth.entity.Role;
import com.fitness.content.dto.ExerciseResponse;
import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.content.repository.ProgramTemplateRepository;
import com.fitness.feedback.dto.FeedbackRequest;
import com.fitness.profile.entity.Profile;
import com.fitness.profile.repository.ProfileRepository;
import com.fitness.program.dto.ScheduleResponse;
import com.fitness.program.dto.ScheduledExerciseResponse;
import com.fitness.program.dto.SubstituteRequest;
import com.fitness.program.entity.LoadDecision;
import com.fitness.program.repository.LoadDecisionRepository;
import com.fitness.program.service.ProgramService;
import com.fitness.support.PostgresIntegrationTest;
import java.time.LocalDate;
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
import org.springframework.http.HttpStatus;

/** §5.5 thay bài khi thiếu thiết bị, và C6 nút "góp ý này sai". */
class SubstituteIntegrationTest extends PostgresIntegrationTest {

	@Autowired
	private TestRestTemplate rest;
	@Autowired
	private ExerciseRepository exercises;
	@Autowired
	private ProfileRepository profiles;
	@Autowired
	private ProgramTemplateRepository templates;
	@Autowired
	private ProgramService programService;
	@Autowired
	private LoadDecisionRepository loadDecisions;

	@Test
	void substitutes_onlyOfferExercisesTheUserHasEquipmentFor() {
		var user = newAuthedUser(Role.USER);
		saveProfile(user.userId(), "DUMBBELL");
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();

		var suggestions = rest.exchange("/api/v1/exercises/" + squatId + "/substitutes", HttpMethod.GET,
				new HttpEntity<>(user.headers()), ExerciseResponse[].class).getBody();

		assertThat(suggestions).isNotNull();
		// Không bao giờ đề xuất chính nó, và không đề xuất bài cần thiết bị chưa có.
		assertThat(suggestions).noneMatch(e -> e.id().equals(squatId));
		assertThat(suggestions).allMatch(e -> Set.of("DUMBBELL").containsAll(e.equipment()));
		// Khớp theo nhóm cơ CHÍNH của squat (QUADS), không phải "trùng bất kỳ nhóm nào" —
		// nếu không, chống đẩy (chung mỗi CORE) cũng thành bài thay cho squat.
		assertThat(suggestions).allMatch(e -> e.muscleGroups().contains("QUADS"));
		assertThat(suggestions).noneMatch(e -> e.slug().equals("push-up"));
	}

	@Test
	void substitute_swapsExerciseInThatWorkoutAndKeepsOriginal() {
		var user = newAuthedUser(Role.USER);
		saveProfile(user.userId(), "BARBELL_RACK", "DUMBBELL", "BENCH");
		UUID templateId = templates.findBySlug("full-body-3x").orElseThrow().getId();
		programService.createProgram(user.userId(), templateId,
				Map.of("barbell-back-squat", 60.0), Set.of(), LocalDate.now());

		ScheduleResponse schedule = getSchedule(user.headers());
		ScheduledExerciseResponse squat = schedule.workouts().get(0).exercises().stream()
				.filter(e -> e.exerciseSlug().equals("barbell-back-squat")).findFirst().orElseThrow();
		UUID replacement = exercises.findBySlug("romanian-deadlift").orElseThrow().getId();

		var swapped = rest.exchange(
				"/api/v1/schedule/exercises/" + squat.id() + "/substitute", HttpMethod.POST,
				new HttpEntity<>(new SubstituteRequest(replacement), user.headers()),
				ScheduledExerciseResponse.class);

		assertThat(swapped.getStatusCode()).isEqualTo(HttpStatus.OK);
		assertThat(swapped.getBody().exerciseId()).isEqualTo(replacement);
		assertThat(swapped.getBody().substitutedFromName()).isEqualTo("Barbell Back Squat");
		// Set/rep giữ tương đương; tải bỏ trống vì mức tạ bài cũ không chuyển sang bài mới.
		assertThat(swapped.getBody().targetSets()).isEqualTo(squat.targetSets());
		assertThat(swapped.getBody().targetReps()).isEqualTo(squat.targetReps());
		assertThat(swapped.getBody().targetLoadKg()).isNull();

		// Chỉ đổi đúng buổi đó, buổi sau vẫn là bài gốc.
		ScheduleResponse after = getSchedule(user.headers());
		assertThat(after.workouts().get(1).exercises())
				.anyMatch(e -> e.exerciseSlug().equals("barbell-back-squat"));
	}

	/** Đau lặp lại (quyết định SUBSTITUTE) thì đổi một lần là đổi luôn mọi buổi sau, không phải đổi lại từng buổi. */
	@Test
	void substitute_sauKhiDauLapLai_doiMoiBuoiSau() {
		var user = newAuthedUser(Role.USER);
		saveProfile(user.userId(), "BARBELL_RACK", "DUMBBELL", "BENCH");
		UUID templateId = templates.findBySlug("full-body-3x").orElseThrow().getId();
		LocalDate start = LocalDate.now();
		UUID programId = programService.createProgram(user.userId(), templateId,
				Map.of("barbell-back-squat", 60.0), Set.of(), start);
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		loadDecisions.save(new LoadDecision(user.userId(), programId, squatId, start.minusDays(1), "SUBSTITUTE",
				null, "PAIN_REPEATED", "{}", "Báo đau lặp lại tuần thứ hai → đề xuất bài thay thế"));

		ScheduledExerciseResponse squat = getSchedule(user.headers()).workouts().get(0).exercises().stream()
				.filter(e -> e.exerciseSlug().equals("barbell-back-squat")).findFirst().orElseThrow();
		UUID replacement = exercises.findBySlug("goblet-squat").orElseThrow().getId();
		rest.exchange("/api/v1/schedule/exercises/" + squat.id() + "/substitute", HttpMethod.POST,
				new HttpEntity<>(new SubstituteRequest(replacement), user.headers()), ScheduledExerciseResponse.class);

		ScheduleResponse after = getSchedule(user.headers());
		assertThat(after.workouts()).allSatisfy(w ->
				assertThat(w.exercises()).noneMatch(e -> e.exerciseSlug().equals("barbell-back-squat")));
		assertThat(after.workouts().get(1).exercises())
				.anyMatch(e -> e.exerciseId().equals(replacement) && "Barbell Back Squat".equals(e.substitutedFromName()));
	}

	/** Buổi sau đã có sẵn bài thay thì giữ nguyên buổi đó: đổi nữa là buổi đó có hai dòng cùng một bài. */
	@Test
	void substitute_sauKhiDauLapLai_giuNguyenBuoiDaCoBaiThay() {
		var user = newAuthedUser(Role.USER);
		saveProfile(user.userId(), "BARBELL_RACK", "DUMBBELL", "BENCH");
		UUID templateId = templates.findBySlug("full-body-3x").orElseThrow().getId();
		LocalDate start = LocalDate.now();
		UUID programId = programService.createProgram(user.userId(), templateId, Map.of(), Set.of(), start);
		UUID squatId = exercises.findBySlug("barbell-back-squat").orElseThrow().getId();
		loadDecisions.save(new LoadDecision(user.userId(), programId, squatId, start.minusDays(1), "SUBSTITUTE",
				null, "PAIN_REPEATED", "{}", "Báo đau lặp lại tuần thứ hai → đề xuất bài thay thế"));
		// Buổi đầu không có romanian-deadlift, buổi kế có sẵn.
		UUID replacement = exercises.findBySlug("romanian-deadlift").orElseThrow().getId();
		ScheduledExerciseResponse squat = getSchedule(user.headers()).workouts().get(0).exercises().stream()
				.filter(e -> e.exerciseId().equals(squatId)).findFirst().orElseThrow();

		rest.exchange("/api/v1/schedule/exercises/" + squat.id() + "/substitute", HttpMethod.POST,
				new HttpEntity<>(new SubstituteRequest(replacement), user.headers()), ScheduledExerciseResponse.class);

		ScheduleResponse after = getSchedule(user.headers());
		assertThat(after.workouts()).allSatisfy(w ->
				assertThat(w.exercises()).extracting(ScheduledExerciseResponse::exerciseId).doesNotHaveDuplicates());
		assertThat(after.workouts().get(1).exercises()).anyMatch(e -> e.exerciseId().equals(squatId));
		assertThat(after.workouts().get(2).exercises()).noneMatch(e -> e.exerciseId().equals(squatId));
	}

	/** Set ghi theo (buổi, bài, số set): hai dòng cùng một bài trong một buổi thì set của dòng này đè lên dòng kia. */
	@Test
	void substitute_baiDaCoTrongBuoi_returns409() {
		var user = newAuthedUser(Role.USER);
		saveProfile(user.userId(), "BARBELL_RACK", "DUMBBELL", "BENCH");
		UUID templateId = templates.findBySlug("full-body-3x").orElseThrow().getId();
		programService.createProgram(user.userId(), templateId, Map.of(), Set.of(), LocalDate.now());
		List<ScheduledExerciseResponse> before = getSchedule(user.headers()).workouts().get(0).exercises();

		var resp = rest.exchange("/api/v1/schedule/exercises/" + before.get(0).id() + "/substitute", HttpMethod.POST,
				new HttpEntity<>(new SubstituteRequest(before.get(1).exerciseId()), user.headers()), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
		assertThat(resp.getBody()).contains("Bài này đã có trong buổi");
		assertThat(getSchedule(user.headers()).workouts().get(0).exercises()).isEqualTo(before);
	}

	@Test
	void substitute_withInactiveExercise_returns400() {
		var user = newAuthedUser(Role.USER);
		saveProfile(user.userId(), "BARBELL_RACK", "DUMBBELL", "BENCH");
		UUID templateId = templates.findBySlug("full-body-3x").orElseThrow().getId();
		programService.createProgram(user.userId(), templateId, Map.of(), Set.of(), LocalDate.now());
		UUID scheduledExerciseId = getSchedule(user.headers()).workouts().get(0).exercises().get(0).id();
		// Bài mới tạo ngay trong test: không đụng bài seed dùng chung với test khác.
		Exercise inactive = new Exercise("test-" + UUID.randomUUID(), "Test", null,
				new String[0], new String[0], null, null, false);
		inactive.deactivate();
		UUID inactiveId = exercises.save(inactive).getId();

		var resp = rest.exchange(
				"/api/v1/schedule/exercises/" + scheduledExerciseId + "/substitute", HttpMethod.POST,
				new HttpEntity<>(new SubstituteRequest(inactiveId), user.headers()), String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	@Test
	void substitute_onSomeoneElsesSchedule_returns404() {
		var owner = newAuthedUser(Role.USER);
		saveProfile(owner.userId(), "BARBELL_RACK", "DUMBBELL", "BENCH");
		UUID templateId = templates.findBySlug("full-body-3x").orElseThrow().getId();
		programService.createProgram(owner.userId(), templateId, Map.of(), Set.of(), LocalDate.now());
		UUID scheduledExerciseId = getSchedule(owner.headers()).workouts().get(0).exercises().get(0).id();

		var stranger = newAuthedUser(Role.USER);
		saveProfile(stranger.userId(), "BARBELL_RACK", "DUMBBELL", "BENCH");
		programService.createProgram(stranger.userId(), templateId, Map.of(), Set.of(), LocalDate.now());

		var resp = rest.exchange(
				"/api/v1/schedule/exercises/" + scheduledExerciseId + "/substitute", HttpMethod.POST,
				new HttpEntity<>(new SubstituteRequest(
						exercises.findBySlug("push-up").orElseThrow().getId()), stranger.headers()),
				String.class);

		assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
	}

	@Test
	void feedback_requiresExactlyOneSource() {
		HttpHeaders headers = newAuthedUser(Role.USER).headers();

		var both = rest.exchange("/api/v1/feedback", HttpMethod.POST,
				new HttpEntity<>(new FeedbackRequest(
						UUID.randomUUID(), UUID.randomUUID(), null, true, null, null), headers), String.class);
		assertThat(both.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

		var neither = rest.exchange("/api/v1/feedback", HttpMethod.POST,
				new HttpEntity<>(new FeedbackRequest(null, null, null, true, null, null), headers), String.class);
		assertThat(neither.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
	}

	private void saveProfile(UUID userId, String... equipment) {
		Profile profile = new Profile(userId);
		profile.patch("STRENGTH", "NEW", (short) 3, equipment, null, null, true, "DONE");
		profiles.save(profile);
	}

	private ScheduleResponse getSchedule(HttpHeaders headers) {
		return rest.exchange("/api/v1/schedule", HttpMethod.GET,
				new HttpEntity<>(headers), ScheduleResponse.class).getBody();
	}
}
