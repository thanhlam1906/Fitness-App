import { expect, it } from "vitest"
import type { ScheduledExerciseView, ScheduledWorkoutView } from "@/features/schedule/types"
import type { SetLogResponse } from "@/features/workout/types"
import { lastLoadKg, takenForSwap } from "./exerciseLogger"

const exercise = (exerciseId: string, direction?: string) =>
  ({ id: `dòng-${exerciseId}`, exerciseId, loadDecision: direction ? { direction } : null }) as ScheduledExerciseView
const workout = (scheduledOn: string, ...exercises: ScheduledExerciseView[]) =>
  ({ id: scheduledOn, scheduledOn, status: "PLANNED", exercises }) as ScheduledWorkoutView

it("thay bài thường: chỉ loại các bài đã có trong buổi này", () => {
  const today = workout("2026-12-25", exercise("squat"), exercise("hít đất"))
  const later = workout("2026-12-27", exercise("squat"), exercise("deadlift"))

  expect([...takenForSwap(today.exercises[0], today, [today, later])]).toEqual(["squat", "hít đất"])
})

it("thay vì đau lặp lại: loại cả bài của các buổi sau sẽ bị đổi theo, không loại bài của buổi khác", () => {
  const painful = exercise("squat", "SUBSTITUTE")
  const before = workout("2026-12-23", exercise("squat"), exercise("bài buổi trước"))
  const today = workout("2026-12-25", painful, exercise("hít đất"))
  const later = workout("2026-12-27", exercise("squat"), exercise("deadlift"))
  const laterWithoutIt = workout("2026-12-29", exercise("bài buổi không có squat"))

  expect([...takenForSwap(painful, today, [before, today, later, laterWithoutIt])]).toEqual([
    "squat",
    "hít đất",
    "deadlift",
  ])
})

const set = (setIndex: number, loadKg: number | null) => ({ setIndex, loadKg }) as SetLogResponse

it("mức tạ gần nhất lấy theo số set lớn nhất đã ghi, bỏ qua set đã bỏ, chưa ghi gì thì null", () => {
  expect(lastLoadKg([set(2, 22.5), set(1, 20), set(3, null)])).toBe(22.5)
  expect(lastLoadKg([])).toBeNull()
})
