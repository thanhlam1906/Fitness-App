import type { ScheduledExerciseView, ScheduledWorkoutView } from "@/features/schedule/types"
import type { SetLogResponse } from "@/features/workout/types"

/**
 * Mã các bài không đưa ra khi "Thay bài" vì đã có trong buổi. Set lưu theo (buổi, bài, số set): hai dòng cùng một bài
 * trong một buổi thì set của dòng này đè lên dòng kia. Đổi vì đau lặp lại là đổi cả các buổi sau có bài đó, nên bài của
 * những buổi ấy cũng tính.
 */
export function takenForSwap(
  exercise: ScheduledExerciseView,
  workout: ScheduledWorkoutView,
  workouts: ScheduledWorkoutView[],
): Set<string> {
  const alsoChanged =
    exercise.loadDecision?.direction === "SUBSTITUTE"
      ? workouts.filter(
          (w) => w.scheduledOn > workout.scheduledOn && w.exercises.some((e) => e.exerciseId === exercise.exerciseId),
        )
      : []
  return new Set([workout, ...alsoChanged].flatMap((w) => w.exercises.map((e) => e.exerciseId)))
}

/** Mức tạ của set ghi gần nhất trong bài, không tính set đã bỏ. Server không hứa thứ tự nên tìm theo số set. */
export function lastLoadKg(sets: SetLogResponse[]): number | null {
  return sets.filter((s) => s.loadKg != null).sort((a, b) => b.setIndex - a.setIndex)[0]?.loadKg ?? null
}
