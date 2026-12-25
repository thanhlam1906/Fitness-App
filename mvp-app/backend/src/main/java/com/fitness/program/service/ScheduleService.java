package com.fitness.program.service;

import com.fitness.content.entity.Exercise;
import com.fitness.content.repository.ExerciseRepository;
import com.fitness.program.dto.AddExerciseRequest;
import com.fitness.program.dto.ScheduleResponse;
import com.fitness.program.dto.ScheduledExerciseResponse;
import com.fitness.program.dto.ScheduledWorkoutResponse;
import com.fitness.program.dto.SubstituteRequest;
import com.fitness.program.dto.UpdateExerciseRequest;
import com.fitness.program.entity.LoadDecision;
import com.fitness.program.entity.Program;
import com.fitness.program.entity.ScheduledExercise;
import com.fitness.program.entity.ScheduledWorkout;
import com.fitness.program.repository.LoadDecisionRepository;
import com.fitness.program.repository.ProgramRepository;
import com.fitness.program.repository.ScheduledExerciseRepository;
import com.fitness.program.repository.ScheduledWorkoutRepository;
import com.fitness.workout.entity.WorkoutSession;
import com.fitness.workout.repository.WorkoutSessionRepository;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Màn 4 concept-frontend-v1.md — "Lịch tuần", màn chính, nguồn sự thật. */
@Service
public class ScheduleService {

	private final ProgramRepository programs;
	private final ScheduledWorkoutRepository scheduledWorkouts;
	private final ScheduledExerciseRepository scheduledExercises;
	private final ExerciseRepository exercises;
	private final LoadDecisionRepository loadDecisions;
	private final WorkoutSessionRepository sessions;

	public ScheduleService(
			ProgramRepository programs, ScheduledWorkoutRepository scheduledWorkouts,
			ScheduledExerciseRepository scheduledExercises, ExerciseRepository exercises,
			LoadDecisionRepository loadDecisions, WorkoutSessionRepository sessions) {
		this.programs = programs;
		this.scheduledWorkouts = scheduledWorkouts;
		this.scheduledExercises = scheduledExercises;
		this.exercises = exercises;
		this.loadDecisions = loadDecisions;
		this.sessions = sessions;
	}

	public ScheduleResponse get(UUID userId) {
		Program program = activeProgramOrThrow(userId);
		List<ScheduledWorkout> workouts = scheduledWorkouts.findByProgramIdOrderByScheduledOn(program.getId());

		Map<UUID, List<ScheduledExercise>> exercisesByWorkout = exercisesByWorkout(workouts);

		Map<UUID, Exercise> exerciseById = exerciseCatalog(exercisesByWorkout);

		// theo exerciseId, mới nhất trước — §5.2 lý do rule hiển thị ngay tại chỗ trên màn lịch
		Map<UUID, List<LoadDecision>> decisionsByExercise = loadDecisions.findByProgramId(program.getId()).stream()
				.collect(Collectors.groupingBy(LoadDecision::getExerciseId));
		decisionsByExercise.values().forEach(list ->
				list.sort(Comparator.comparing(LoadDecision::getEffectiveFrom).reversed()));

		LocalDate today = LocalDate.now();
		Set<UUID> inProgress = sessions.findByUserIdAndStatus(userId, "IN_PROGRESS").stream()
				.map(WorkoutSession::getScheduledWorkoutId)
				.collect(Collectors.toSet());
		List<ScheduledWorkoutResponse> views = workouts.stream()
				.map(w -> new ScheduledWorkoutResponse(
						w.getId(), w.getScheduledOn(), w.getWeekIndex(), w.getLabel(),
						w.displayStatus(today), inProgress.contains(w.getId()),
						// Buổi đã bị xoá hết bài thì không có trong map.
						exercisesByWorkout.getOrDefault(w.getId(), List.of()).stream()
								.sorted(Comparator.comparingInt(ScheduledExercise::getOrderIndex))
								.map(se -> toView(se, exerciseById,
										latestDecisionAsOf(decisionsByExercise, se.getExerciseId(), w.getScheduledOn())))
								.toList()))
				.toList();

		return new ScheduleResponse(
				program.getId(), program.getStartDate(), Arrays.asList(program.getRestDays()), views);
	}

	/**
	 * Lịch đã hết thì xếp thêm 4 tuần vào chính chương trình này, nên buổi đã tập, chuỗi tiến độ và lý do đổi tạ còn nguyên.
	 * Chép từ các buổi cũ chứ không sinh lại từ mẫu: người tập có thể đã tự thêm, bớt bài hay sửa set, rep.
	 * Còn buổi chưa tập thì không xếp thêm và không báo lỗi: máy khác đã xếp trước, hoặc lần bấm trước đã xếp mà câu trả lời
	 * rớt giữa đường. Hai yêu cầu cùng lúc thì UNIQUE (program_id, scheduled_on) chặn cái sau.
	 */
	// ponytail: bài thêm, bớt riêng ở buổi cuối cũng theo sang 4 tuần mới. Muốn tách phải lưu dấu "chỉ sửa buổi này".
	@Transactional
	public void continueProgram(UUID userId) {
		Program program = activeProgramOrThrow(userId);
		List<ScheduledWorkout> past = scheduledWorkouts.findByProgramIdOrderByScheduledOn(program.getId());
		LocalDate today = LocalDate.now();
		if (past.isEmpty() || past.stream().anyMatch(w -> "PLANNED".equals(w.displayStatus(today)))) {
			return;
		}
		List<ScheduledWorkout> recent = past.reversed();
		Map<UUID, List<ScheduledExercise>> rows = exercisesByWorkout(past);
		List<LoadDecision> decisions = loadDecisions.findByProgramId(program.getId());
		Map<LocalDate, List<LoadDecision>> decisionsOn = decisions.stream()
				.collect(Collectors.groupingBy(LoadDecision::getEffectiveFrom));

		// Tập xong một buổi thì mức tạ mới chỉ ghi vào các buổi SAU nó, nên lần tăng, giảm cuối của một bài có thể chưa nằm
		// ở buổi nào. Đi ngược từ buổi cuối: từ lần đổi gần nhất trở về trước, buổi nào chép cũng lấy mức sau khi đổi.
		Map<UUID, BigDecimal> changedLoad = new HashMap<>();
		Map<UUID, BigDecimal> loadByRow = new HashMap<>();
		// Dòng gần nhất còn giữ đúng bài, và dòng đã thay một bài vì đau lặp lại (khoá là bài gốc).
		Map<UUID, ScheduledExercise> lastRow = new HashMap<>();
		Map<UUID, ScheduledExercise> painSwap = new HashMap<>();
		for (ScheduledWorkout workout : recent) {
			List<LoadDecision> decided = decisionsOn.getOrDefault(workout.getScheduledOn(), List.of());
			for (ScheduledExercise row : rows.getOrDefault(workout.getId(), List.of())) {
				UUID exerciseId = row.getExerciseId();
				if (row.getTargetLoadKg() != null) {
					decided.stream().filter(d -> d.getExerciseId().equals(exerciseId) && d.getDeltaKg() != null)
							.forEach(d -> changedLoad.putIfAbsent(exerciseId, row.getTargetLoadKg().add(d.getDeltaKg())));
				}
				loadByRow.put(row.getId(), changedLoad.getOrDefault(exerciseId, row.getTargetLoadKg()));
				UUID original = row.getSubstitutedFrom();
				if (original == null) {
					lastRow.putIfAbsent(exerciseId, row);
				} else if (!lastRow.containsKey(original)
						&& painSubstituteSuggested(decisions, original, workout.getScheduledOn())) {
					painSwap.putIfAbsent(original, row);
				}
			}
		}

		Set<DayOfWeek> trainingDays = EnumSet.allOf(DayOfWeek.class);
		Arrays.stream(program.getRestDays()).forEach(d -> trainingDays.remove(DayOfWeek.of(d)));
		LocalDate last = past.getLast().getScheduledOn();
		LocalDate start = last.isBefore(today) ? today : last.plusDays(1);
		List<ScheduledWorkout> lastCycle = past.subList(past.size() - cycleLength(past), past.size());
		int position = 0;
		for (LocalDate date : new ScheduleGenerator().customDates(trainingDays, start, ProgramService.WEEKS_TO_GENERATE)) {
			// Lịch mẫu quay vòng theo thứ tự buổi; lịch tự thiết kế gắn buổi với thứ trong tuần.
			ScheduledWorkout source = program.getTemplateId() != null
					? lastCycle.get(position++ % lastCycle.size())
					: recent.stream().filter(w -> w.getScheduledOn().getDayOfWeek() == date.getDayOfWeek())
							.findFirst().orElseThrow();
			ScheduledWorkout workout = scheduledWorkouts.save(new ScheduledWorkout(program.getId(), date,
					(short) (ChronoUnit.DAYS.between(program.getStartDate(), date) / 7 + 1), source.getLabel()));

			Set<UUID> present = new HashSet<>();
			List<ScheduledExercise> sourceRows = rows.getOrDefault(source.getId(), List.of());
			for (ScheduledExercise row : sourceRows) {
				UUID exerciseId = row.getExerciseId();
				ScheduledExercise loadFrom = row;
				UUID original = row.getSubstitutedFrom();
				if (original != null && !painSubstituteSuggested(decisions, original, source.getScheduledOn())) {
					// Bài thay cho đúng một buổi thì 4 tuần mới quay về bài gốc. Mức tạ lấy của cùng loại buổi trước: lịch tự
					// thiết kế có thể đặt một bài hai mức ở hai ngày. Không còn dòng nào thì để trống cho người tập nhập.
					exerciseId = original;
					loadFrom = recent.stream().filter(w -> Objects.equals(w.getLabel(), source.getLabel()))
							.flatMap(w -> rows.getOrDefault(w.getId(), List.of()).stream())
							.filter(r -> r.getSubstitutedFrom() == null && r.getExerciseId().equals(original))
							.findFirst().orElse(lastRow.get(original));
				}
				// Bài thay vì đau lặp lại thì loại buổi nào cũng thay, trừ buổi đã có sẵn bài thay, như substitute.
				ScheduledExercise swap = painSwap.get(exerciseId);
				if (swap != null && sourceRows.stream().noneMatch(r -> r.getExerciseId().equals(swap.getExerciseId()))) {
					exerciseId = swap.getExerciseId();
					loadFrom = swap;
				}
				// Bài gốc có thể đã được thêm lại vào chính buổi đó, xem hasExercise.
				if (present.add(exerciseId)) {
					scheduledExercises.save(new ScheduledExercise(workout.getId(), exerciseId,
							(short) row.getOrderIndex(), (short) row.getTargetSets(), (short) row.getTargetReps(),
							(short) row.getTargetRepsMax(), loadFrom == null ? null : loadByRow.get(loadFrom.getId()),
							row.getRestSeconds()));
				}
			}
		}
	}

	/** Số buổi của một vòng (A, B, A, B là 2). Đọc từ lịch, vì admin có thể đã sửa mẫu sau khi lịch được tạo. */
	private static int cycleLength(List<ScheduledWorkout> workouts) {
		List<String> labels = workouts.stream().map(ScheduledWorkout::getLabel).toList();
		int length = 1;
		while (!labels.subList(length, labels.size()).equals(labels.subList(0, labels.size() - length))) {
			length++;
		}
		return length;
	}

	/**
	 * §5.5 — thay bài khi thiếu thiết bị. Chỉ đổi ĐÚNG buổi đang mở: người dùng
	 * thiếu thiết bị hôm nay không có nghĩa là thiếu cả 4 tuần tới. Riêng bài đang
	 * có gợi ý đổi vì đau lặp lại thì đổi cả các buổi sau.
	 */
	@Transactional
	public ScheduledExerciseResponse substitute(UUID userId, UUID scheduledExerciseId, SubstituteRequest request) {
		Program program = activeProgramOrThrow(userId);
		ScheduledExercise target = scheduledExercises.findById(scheduledExerciseId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài trong lịch"));

		ScheduledWorkout workout = scheduledWorkouts.findById(target.getScheduledWorkoutId()).orElseThrow();
		if (!workout.getProgramId().equals(program.getId())) {
			// Lớp 1 concept-backend-v1.md §5: không đụng được vào lịch của người khác.
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài trong lịch");
		}
		// Bài chưa duyệt hay đã xoá (is_active = false) người tập không được chọn, chỉ bài đang bật.
		if (exercises.findById(request.exerciseId()).filter(Exercise::isActive).isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bài thay thế không tồn tại");
		}
		if (hasExercise(workout.getId(), request.exerciseId())) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Bài này đã có trong buổi, chọn bài khác");
		}

		UUID painfulExerciseId = target.getExerciseId();
		boolean painRepeated = painSubstituteSuggested(
				loadDecisions.findByProgramId(program.getId()), painfulExerciseId, workout.getScheduledOn());
		target.substituteWith(request.exerciseId());
		scheduledExercises.save(target);
		if (painRepeated) {
			// Đau lặp lại thì đổi luôn mọi buổi sau (người dùng chốt 11-18). Đổi vì thiếu thiết bị vẫn
			// chỉ đổi đúng buổi đó như trước.
			scheduledWorkouts.findByProgramIdOrderByScheduledOn(program.getId()).stream()
					.filter(w -> w.getScheduledOn().isAfter(workout.getScheduledOn()) && "PLANNED".equals(w.getStatus()))
					// Buổi đã có sẵn bài thay thì để nguyên, người tập tự chọn bài khác khi tới buổi đó.
					.filter(w -> !hasExercise(w.getId(), request.exerciseId()))
					.flatMap(w -> scheduledExercises.findByScheduledWorkoutId(w.getId()).stream())
					.filter(se -> se.getExerciseId().equals(painfulExerciseId))
					.forEach(se -> {
						se.substituteWith(request.exerciseId());
						scheduledExercises.save(se);
					});
		}
		return toView(target, exerciseCatalog(Map.of(workout.getId(), List.of(target))), null);
	}

	/** Sửa set/rep/tạ của một bài trong ĐÚNG buổi đang mở — buổi khác giữ nguyên. */
	public ScheduledExerciseResponse updateExercise(
			UUID userId, UUID scheduledExerciseId, UpdateExerciseRequest request) {
		ScheduledExercise target = editableExerciseOrThrow(userId, scheduledExerciseId);
		target.updateTargets(request.targetSets(), request.targetReps(), request.targetRepsMax(),
				request.targetLoadKg(), request.restSeconds());
		scheduledExercises.save(target);
		return toView(target, exerciseCatalog(
				Map.of(target.getScheduledWorkoutId(), List.of(target))), null);
	}

	public ScheduledExerciseResponse addExercise(UUID userId, UUID scheduledWorkoutId, AddExerciseRequest request) {
		ScheduledWorkout workout = scheduledWorkouts.findById(scheduledWorkoutId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy buổi tập"));
		requireEditable(userId, workout);
		if (exercises.findById(request.exerciseId()).filter(Exercise::isActive).isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bài tập không tồn tại");
		}
		if (hasExercise(scheduledWorkoutId, request.exerciseId())) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Bài này đã có trong buổi, chọn bài khác");
		}

		// order_index unique theo buổi; max+1 vẫn đúng kể cả sau khi xoá bài ở giữa.
		short orderIndex = (short) (scheduledExercises.findByScheduledWorkoutId(scheduledWorkoutId).stream()
				.mapToInt(ScheduledExercise::getOrderIndex).max().orElse(0) + 1);
		ScheduledExercise added = scheduledExercises.save(new ScheduledExercise(
				scheduledWorkoutId, request.exerciseId(), orderIndex,
				request.targetSets().shortValue(), request.targetReps().shortValue(),
				request.targetRepsMax().shortValue(), request.targetLoadKg(),
				request.restSeconds() == null ? null : request.restSeconds().shortValue()));
		return toView(added, exerciseCatalog(Map.of(scheduledWorkoutId, List.of(added))), null);
	}

	public void removeExercise(UUID userId, UUID scheduledExerciseId) {
		scheduledExercises.delete(editableExerciseOrThrow(userId, scheduledExerciseId));
	}

	/**
	 * Kết thúc buổi tập thì buổi trong lịch thành DONE. Bảng lịch thuộc program nên workout gọi qua
	 * đây, không tự save (spec chuẩn cấu trúc §4.4). Chạy trong transaction kết thúc buổi của workout.
	 */
	public void markDone(UUID scheduledWorkoutId) {
		ScheduledWorkout workout = scheduledWorkouts.findById(scheduledWorkoutId).orElseThrow();
		workout.updateStatus("DONE");
		scheduledWorkouts.save(workout);
	}

	private ScheduledExercise editableExerciseOrThrow(UUID userId, UUID scheduledExerciseId) {
		ScheduledExercise target = scheduledExercises.findById(scheduledExerciseId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài trong lịch"));
		requireEditable(userId, scheduledWorkouts.findById(target.getScheduledWorkoutId()).orElseThrow());
		return target;
	}

	/**
	 * Buổi đã tập xong là bản ghi lịch sử — set_logs so với đúng set/rep đã lên
	 * kế hoạch lúc đó, sửa lại thì báo cáo tiến độ nói dối.
	 */
	private void requireEditable(UUID userId, ScheduledWorkout workout) {
		if (!workout.getProgramId().equals(activeProgramOrThrow(userId).getId())) {
			// Lớp 1 concept-backend-v1.md §5: không đụng được vào lịch của người khác.
			throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài trong lịch");
		}
		if (!"PLANNED".equals(workout.getStatus())) {
			throw new ResponseStatusException(HttpStatus.CONFLICT, "Buổi này đã tập xong, không sửa được nữa");
		}
	}

	/** set_logs khoá theo (buổi, bài, số set): hai dòng cùng một bài trong một buổi thì set của dòng này đè lên dòng kia. */
	private boolean hasExercise(UUID scheduledWorkoutId, UUID exerciseId) {
		return scheduledExercises.findByScheduledWorkoutId(scheduledWorkoutId).stream()
				.anyMatch(se -> se.getExerciseId().equals(exerciseId));
	}

	private Program activeProgramOrThrow(UUID userId) {
		return programs.findByUserIdAndStatus(userId, "ACTIVE")
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Chưa có chương trình đang chạy"));
	}

	private Map<UUID, List<ScheduledExercise>> exercisesByWorkout(List<ScheduledWorkout> workouts) {
		return scheduledExercises.findByScheduledWorkoutIdIn(workouts.stream().map(ScheduledWorkout::getId).toList()).stream()
				.collect(Collectors.groupingBy(ScheduledExercise::getScheduledWorkoutId));
	}

	/** Bài gốc của một dòng đã thay cũng phải nạp — hiển thị "thay cho <bài cũ>". */
	private Map<UUID, Exercise> exerciseCatalog(Map<UUID, List<ScheduledExercise>> exercisesByWorkout) {
		List<UUID> ids = exercisesByWorkout.values().stream()
				.flatMap(List::stream)
				.flatMap(se -> se.getSubstitutedFrom() == null
						? java.util.stream.Stream.of(se.getExerciseId())
						: java.util.stream.Stream.of(se.getExerciseId(), se.getSubstitutedFrom()))
				.distinct()
				.toList();
		return exercises.findAllById(ids).stream().collect(Collectors.toMap(Exercise::getId, e -> e));
	}

	/** Quyết định đang áp cho bài này ở buổi đó là "đổi bài vì đau lặp lại". */
	private static boolean painSubstituteSuggested(List<LoadDecision> decisions, UUID exerciseId, LocalDate scheduledOn) {
		return decisions.stream()
				.filter(d -> d.getExerciseId().equals(exerciseId) && !d.getEffectiveFrom().isAfter(scheduledOn))
				.max(Comparator.comparing(LoadDecision::getEffectiveFrom))
				.map(d -> "SUBSTITUTE".equals(d.getDirection()))
				.orElse(false);
	}

	/** Quyết định gần nhất KHÔNG SAU ngày buổi này — buổi cũ hơn giữ nguyên lý do đã áp dụng lúc đó. */
	private LoadDecision latestDecisionAsOf(
			Map<UUID, List<LoadDecision>> decisionsByExercise, UUID exerciseId, LocalDate scheduledOn) {
		return decisionsByExercise.getOrDefault(exerciseId, List.of()).stream()
				.filter(d -> !d.getEffectiveFrom().isAfter(scheduledOn))
				.findFirst()
				.orElse(null);
	}

	private ScheduledExerciseResponse toView(
			ScheduledExercise se, Map<UUID, Exercise> exerciseById, LoadDecision decision) {
		Exercise exercise = exerciseById.get(se.getExerciseId());
		Exercise original = se.getSubstitutedFrom() == null ? null : exerciseById.get(se.getSubstitutedFrom());
		return new ScheduledExerciseResponse(
				se.getId(), se.getExerciseId(), exercise.getSlug(), exercise.getNameEn(), exercise.getDescription(),
				List.of(exercise.getMuscleGroups()), List.of(exercise.getStepsVi()), List.of(exercise.getMistakesVi()),
				exercise.isAnalyzable(), exercise.getUpdatedAt(),
				se.getOrderIndex(), se.getTargetSets(), se.getTargetReps(), se.getTargetRepsMax(),
				se.getTargetLoadKg(), se.getRestSeconds() == null ? null : (int) se.getRestSeconds(),
				original == null ? null : original.getNameEn(),
				decision == null ? null : ScheduledExerciseResponse.LoadDecisionResponse.from(decision));
	}
}
