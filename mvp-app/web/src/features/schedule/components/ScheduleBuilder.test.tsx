import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import { ScheduleBuilder } from "./ScheduleBuilder"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})
beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

const squat = { id: "e1", slug: "squat", nameEn: "Squat", nameVi: null, muscleGroups: ["QUADS"], active: true }

function openPicker() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ScheduleBuilder onCreated={vi.fn()} />
    </QueryClientProvider>,
  )
  // Form dùng được ngay khi danh sách bài chưa về: chọn ngày rồi mở khung chọn bài.
  fireEvent.click(screen.getByRole("button", { name: "T2" }))
  fireEvent.click(screen.getByRole("button", { name: "Thêm bài" }))
}

it("danh sách bài chưa về: chọn ngày được luôn, chỉ khung chọn bài chờ, về là chọn được", async () => {
  let arrive!: (list: unknown[]) => void
  api.get.mockReturnValue(new Promise((done) => (arrive = done)))
  openPicker()
  expect(screen.getByRole("status", { name: "Đang tải" })).toBeInTheDocument()

  arrive([squat])
  fireEvent.click(await screen.findByRole("button", { name: /Squat/ }))

  expect(screen.getByRole("button", { name: /Bài tập: Squat/ })).toBeInTheDocument()
  expect(api.get).toHaveBeenCalledWith("/exercises?guide=false")
})

it("danh sách bài tải lỗi: khung chọn bài báo lỗi và cho thử lại, không giả như không có bài nào", async () => {
  api.get.mockRejectedValueOnce(new Error("Mất mạng")).mockResolvedValue([squat])
  openPicker()

  expect(await screen.findByText("Mất mạng")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Thử lại" }))
  expect(await screen.findByRole("button", { name: /Squat/ })).toBeInTheDocument()
})
