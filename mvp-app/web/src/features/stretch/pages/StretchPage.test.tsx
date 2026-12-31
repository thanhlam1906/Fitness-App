import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { Stretch } from "@/features/stretch/types"
import { StretchPage } from "./StretchPage"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  api.post.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const DATE = "2026-12-30"
const s = (slug: string, perSide: boolean): Stretch => ({
  slug, name: "Bài " + slug, holdSeconds: 3, perSide, steps: ["Bước một"], imageVersion: null, done: false,
})

function open(items: Stretch[], bai = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(["stretches", DATE], { items })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/stretch/${DATE}?bai=${bai}`]}>
        <Routes>
          <Route path="/stretch/:date" element={<StretchPage />} />
          <Route path="/schedule" element={<div>Màn Lịch</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

// Tua từng giây: mỗi giây màn mới hẹn giây kế tiếp, tua một lần cả 3 giây thì chỉ chạy hẹn đầu tiên.
async function seconds(n: number) {
  for (let i = 0; i < n; i++) await act(() => vi.advanceTimersByTimeAsync(1000))
}

it("bài hai bên: hết giờ bên trái thì sang bên phải, hết bên phải thì tính xong và sang bài sau", async () => {
  open([s("a", true), s("b", false)])
  expect(screen.getByText("Bên trái")).toBeInTheDocument()
  expect(screen.getByRole("timer")).toHaveTextContent("0:03")

  await seconds(3)
  expect(screen.getByText("Bên phải")).toBeInTheDocument()
  expect(screen.getByRole("timer")).toHaveTextContent("0:03")
  expect(api.post).not.toHaveBeenCalled()

  await seconds(3)
  expect(screen.getByText("Bài b")).toBeInTheDocument()
  expect(screen.getByText("Bài 2/2")).toBeInTheDocument()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post).toHaveBeenCalledWith("/stretches/done", { date: DATE, slug: "a" })
})

it("tạm dừng thì đồng hồ đứng; bài cuối hết giờ thì về Lịch", async () => {
  open([s("a", true), s("b", false)], 1)
  fireEvent.click(screen.getByRole("button", { name: "Tạm dừng" }))
  await seconds(5)
  expect(screen.getByRole("timer")).toHaveTextContent("0:03")

  fireEvent.click(screen.getByRole("button", { name: "Tiếp tục" }))
  await seconds(3)
  expect(screen.getByText("Màn Lịch")).toBeInTheDocument()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(api.post).toHaveBeenCalledWith("/stretches/done", { date: DATE, slug: "b" })
})

it("bấm Bài sau: bài đang làm tính xong, sang bài sau ngay", async () => {
  open([s("a", true), s("b", false)])
  fireEvent.click(screen.getByRole("button", { name: "Bài sau" }))
  await act(() => vi.advanceTimersByTimeAsync(0))
  expect(screen.getByText("Bài 2/2")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Xong" })).toBeInTheDocument()
  expect(api.post).toHaveBeenCalledWith("/stretches/done", { date: DATE, slug: "a" })
})
