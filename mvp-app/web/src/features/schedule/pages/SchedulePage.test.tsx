import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { ScheduledWorkoutView } from "@/features/schedule/types"
import { toIso } from "@/features/schedule/utils/weeks"
import { SchedulePage } from "./SchedulePage"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

/** Ngày cách hôm nay `offset` ngày. */
const day = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return toIso(d)
}
const workout = (offset: number, status: ScheduledWorkoutView["status"]): ScheduledWorkoutView => ({
  id: day(offset), scheduledOn: day(offset), weekIndex: 1, label: "A", status, inProgress: false, exercises: [],
})
const schedule = (...workouts: ScheduledWorkoutView[]) => ({ programId: "p", startDate: day(-28), restDays: [], workouts })

function open() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <SchedulePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it("lịch đã hết: có ba lựa chọn dưới lịch, bấm tập tiếp thì thẻ ẩn khi lịch mới về", async () => {
  const past = [workout(-4, "DONE"), workout(-2, "MISSED")]
  api.get.mockResolvedValueOnce(schedule(...past)).mockResolvedValue(schedule(...past, workout(1, "PLANNED")))
  api.post.mockResolvedValue(undefined)
  open()

  expect(await screen.findByText("Lịch tập đã kết thúc")).toBeInTheDocument()
  expect(screen.getByText("đã tập 1/2 buổi")).toBeInTheDocument()
  expect(screen.getByRole("link", { name: "Chọn lịch khác" })).toHaveAttribute("href", "/program")
  expect(screen.getByRole("link", { name: "Tự thiết kế" })).toHaveAttribute("href", "/my-schedule")
  // Thẻ của ngày trống chỉ nhắc lại điều vừa nói ở trên.
  expect(screen.queryByText("Ngoài thời gian chương trình")).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole("button", { name: "Tập tiếp 4 tuần" }))

  expect(await screen.findByText(/^Buổi tới/)).toBeInTheDocument()
  expect(screen.queryByText("Lịch tập đã kết thúc")).not.toBeInTheDocument()
  expect(api.post).toHaveBeenCalledWith("/schedule/continue", {})
})

it("không xếp được thì báo lỗi ngay trong thẻ và bấm lại được", async () => {
  api.get.mockResolvedValue(schedule(workout(-2, "DONE")))
  api.post.mockRejectedValue(new Error("Mất mạng"))
  open()

  fireEvent.click(await screen.findByRole("button", { name: "Tập tiếp 4 tuần" }))

  expect(await screen.findByRole("alert")).toHaveTextContent("Mất mạng")
  await waitFor(() => expect(screen.getByRole("button", { name: "Tập tiếp 4 tuần" })).toBeEnabled())
})

it("buổi cuối là hôm nay mà chưa tập thì lịch chưa hết", async () => {
  api.get.mockResolvedValue(schedule(workout(-2, "DONE"), workout(0, "PLANNED")))
  open()

  expect(await screen.findByRole("region", { name: /^Hôm nay,/ })).toBeInTheDocument()
  expect(screen.queryByText("Lịch tập đã kết thúc")).not.toBeInTheDocument()
})
