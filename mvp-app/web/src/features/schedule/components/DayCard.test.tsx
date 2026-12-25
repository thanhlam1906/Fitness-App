import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it } from "vitest"
import type { ScheduledExerciseView, ScheduledWorkoutView } from "@/features/schedule/types"
import type { SessionResponse } from "@/features/workout/types"
import { DayCard } from "./DayCard"

afterEach(cleanup)

const exercise = (id: string, name: string): ScheduledExerciseView => ({
  id: "se-" + id, exerciseId: id, exerciseSlug: id, exerciseName: name, description: null, muscleGroups: [], stepsVi: [], mistakesVi: [],
  analyzable: false, orderIndex: 1, targetSets: 3, targetReps: 5, targetRepsMax: 5,
  targetLoadKg: null, restSeconds: null, substitutedFromName: null, loadDecision: null,
})

it("buổi đã tập: bài không tập set nào chỉ ghi Không tập, không ghi mức tạ", () => {
  const workout: ScheduledWorkoutView = {
    id: "w1", scheduledOn: "2026-12-24", weekIndex: 1, label: "A", status: "DONE", inProgress: false,
    exercises: [exercise("bench", "Bench Press"), exercise("row", "Bent-over Row")],
  }
  const session: SessionResponse = {
    id: "s1", userId: "u1", scheduledWorkoutId: "w1", status: "DONE",
    startedAt: "2026-12-24T10:00:00Z", finishedAt: "2026-12-24T10:04:00Z", sessionRpe: 7,
    sets: [{ id: "b1", exerciseId: "bench", setIndex: 1, targetReps: 5, reps: 5, loadKg: 42.5, rpe: null, skipped: false, skipReason: null }],
  }
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(["session-of-day", "w1"], session)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DayCard
          cell={{ date: "2026-12-24", weekday: 4, isToday: true, isRestDay: false, inMonth: true, workout }}
          workouts={[workout]}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  const row = (name: string) => screen.getByText(name).parentElement!.parentElement!
  expect(row("Bench Press")).toHaveTextContent("Bench Press42,5 kgMục tiêu 3×55")
  expect(row("Bent-over Row")).toHaveTextContent("Bent-over RowMục tiêu 3×5Không tập")
})
