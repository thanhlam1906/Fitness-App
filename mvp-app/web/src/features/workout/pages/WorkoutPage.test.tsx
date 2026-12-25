import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { SetLogInput } from "@/features/workout/types"
import { WorkoutPage } from "./WorkoutPage"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

const exercise = (exerciseId: string, exerciseName: string, targetLoadKg: number | null = null) => ({
  id: `dong-${exerciseId}`,
  exerciseId,
  exerciseSlug: exerciseId,
  exerciseName,
  description: null,
  muscleGroups: ["QUADS"],
  stepsVi: [],
  mistakesVi: [],
  analyzable: false,
  orderIndex: 1,
  targetSets: 3,
  targetReps: 8,
  targetRepsMax: 12,
  targetLoadKg,
  restSeconds: 60,
  substitutedFromName: null,
  loadDecision: null,
})

let sets: unknown[]
let suggestions: { id: string; nameEn: string }[]
let exercises: ReturnType<typeof exercise>[]

beforeEach(() => {
  vi.resetAllMocks()
  sets = []
  suggestions = []
  exercises = [exercise("squat", "Goblet Squat"), exercise("push-up", "Push-Up")]
  api.get.mockImplementation((path: string) =>
    Promise.resolve(
      path.endsWith("/substitutes")
        ? suggestions
        : {
            workouts: [
              {
                id: "w1",
                scheduledOn: "2026-12-25",
                label: "A",
                status: "PLANNED",
                inProgress: true,
                exercises,
              },
            ],
          },
    ),
  )
  api.post.mockImplementation((path: string, body: SetLogInput) =>
    Promise.resolve(
      path === "/sessions"
        ? { id: "s1", scheduledWorkoutId: "w1", status: "IN_PROGRESS", sets }
        : { ...body, id: `log-${body.setIndex}` },
    ),
  )
})
afterEach(cleanup)

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/workout/w1"]}>
        <Routes>
          <Route path="/workout/:scheduledWorkoutId" element={<WorkoutPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it("bài chưa có mức tạ gợi ý: ghi xong set 1 thì set 2 giữ mức tạ vừa ghi, không về 0", async () => {
  renderPage()

  fireEvent.change(await screen.findByLabelText("Tạ (kg)"), { target: { value: "20" } })
  fireEvent.click(screen.getByRole("button", { name: "Lưu set 1" }))

  await screen.findByRole("button", { name: "Lưu set 2" })
  expect(screen.getByLabelText<HTMLInputElement>("Tạ (kg)").value).toBe("20")
})

it("set đã bỏ không có dấu tích hoàn thành, set đã tập thì có", async () => {
  sets = [
    { id: "l1", exerciseId: "squat", setIndex: 1, reps: 8, loadKg: 20, rpe: null, skipped: false, skipReason: null },
    { id: "l2", exerciseId: "squat", setIndex: 2, reps: null, loadKg: null, rpe: null, skipped: true, skipReason: "TIRED" },
  ]
  renderPage()

  const skipped = await screen.findByText("bỏ set · Mệt")
  expect(skipped.parentElement!.querySelector("svg")).toBeNull()
  expect(screen.getByText("8 rep · 20 kg").parentElement!.querySelector("svg")).not.toBeNull()
})

it("lý do đổi tạ do máy đưa ra có nút báo góp ý sai", async () => {
  const decision = { id: "d1", direction: "UP", deltaKg: 2.5, messageVi: "Đủ rep mọi set" }
  exercises = [{ ...exercise("squat", "Back Squat", 60), loadDecision: decision as never }]
  renderPage()

  await screen.findByText("Đủ rep mọi set")
  expect(screen.getByRole("button", { name: "Góp ý này sai?" })).toBeTruthy()
})

it("Thay bài xong thì ô Tạ không giữ số của bài cũ", async () => {
  exercises = [exercise("squat", "Back Squat", 60)]
  suggestions = [{ id: "goblet", nameEn: "Goblet Squat" }]
  renderPage()
  expect((await screen.findByLabelText<HTMLInputElement>("Tạ (kg)")).value).toBe("60")

  const swapped = { ...exercise("goblet", "Goblet Squat"), id: "dong-squat" }
  api.post.mockImplementation(() => {
    exercises = [swapped]
    return Promise.resolve(swapped)
  })
  fireEvent.click(screen.getByRole("button", { name: "Thay bài" }))
  fireEvent.click(await screen.findByRole("button", { name: "Goblet Squat" }))

  await screen.findByText("Goblet Squat", { selector: "div" })
  expect(screen.getByLabelText<HTMLInputElement>("Tạ (kg)").value).toBe("0")
})

it("Thay bài: không đưa ra bài đã có trong buổi, hiện 12 bài đầu rồi mới tới Xem thêm", async () => {
  suggestions = [
    { id: "push-up", nameEn: "Push-Up trong gợi ý" },
    ...Array.from({ length: 13 }, (_, i) => ({ id: `goi-y-${i + 1}`, nameEn: `Gợi ý ${i + 1}` })),
  ]
  renderPage()

  fireEvent.click(await screen.findByRole("button", { name: "Thay bài" }))

  await screen.findByRole("button", { name: "Gợi ý 12" })
  expect(screen.queryByRole("button", { name: "Push-Up trong gợi ý" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Gợi ý 13" })).toBeNull()

  fireEvent.click(screen.getByRole("button", { name: "Xem thêm" }))
  expect(screen.getByRole("button", { name: "Gợi ý 13" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Xem thêm" })).toBeNull()
})
