import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { BrowserRouter } from "react-router"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { MealDay } from "@/features/nutrition/types"
import type { MealHistory } from "@/features/nutrition/utils/history"
import { MealsPage } from "./MealsPage"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), del: vi.fn() }))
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

const target = {
  kcal: 2810,
  proteinG: 126,
  carbG: 401,
  fatG: 78,
  custom: false,
  suggested: null,
  basis: { weightKg: 70, heightCm: 175, age: 30, gender: "MALE", sessionsPerWeek: 4, goal: "MUSCLE", activityFactor: 1.55, goalFactor: 1.1, formula: "MIFFLIN" as const, bodyFatPct: null },
}
const entry = {
  id: "e1",
  date: "2026-12-01",
  meal: "DINNER" as const,
  foodId: "f1",
  foodName: "Phở bò",
  portionLabel: "1 tô",
  servings: 1.5,
  eaten: false,
  kcal: 450,
  proteinG: 27,
  carbG: 54,
  fatG: 13,
}

function day(overrides: Partial<MealDay> = {}): MealDay {
  return {
    date: "2026-12-01",
    entries: [entry],
    planned: { kcal: 2150, proteinG: 98, carbG: 262, fatG: 71 },
    eaten: { kcal: 1050, proteinG: 50, carbG: 120, fatG: 40 },
    target,
    ...overrides,
  }
}

const chartDays = (eaten: (number | null)[]) =>
  eaten.map((eatenKcal, i) => ({ date: `2026-11-${String(30 - eaten.length + 1 + i).padStart(2, "0")}`, eatenKcal }))
let history: MealHistory

/** api.get giả: lịch sử ăn trả `history`, đường dẫn khác theo từng bài. */
function serve(other: (path: string) => unknown) {
  api.get.mockImplementation((path: string) =>
    path.startsWith("/meals/history") ? Promise.resolve(history) : other(path),
  )
}

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BrowserRouter>
        <MealsPage />
      </BrowserRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  history = { targetKcal: 2810, days: chartDays([2400, null, 2650]) }
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(2026, 11, 1, 12, 0))
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

describe("MealsPage", () => {
  // "Xem thực đơn" trên thẻ trợ lý mở /meals?date=<ngày đầu của thẻ> (design-dinh-duong-v1 §7.3).
  it("có ?date= thì mở đúng ngày đó", async () => {
    serve((path) => Promise.resolve(path.startsWith("/meals") ? day({ date: "2026-12-20" }) : []))
    window.history.pushState({}, "", "/meals?date=2026-12-20")
    renderPage()

    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/meals?date=2026-12-20"))
    window.history.pushState({}, "", "/")
  })

  // Người dùng góp ý UI 12-02: khung tổng chỉ còn số / mức nên ăn, bỏ "còn N", dòng "Tính từ…" và nút báo sai.
  it("có mức nên ăn: hai tổng so với mức, không còn chữ còn N, dòng tính từ, nút báo sai", async () => {
    serve((path) => Promise.resolve(path.startsWith("/meals") ? day() : []))
    renderPage()

    expect(await screen.findByText("2.150")).toBeTruthy()
    expect(screen.getByText("/ 2.810 calo")).toBeTruthy()
    expect(screen.getByText(/Đã ăn 1.050/)).toBeTruthy()
    expect(screen.queryByText(/còn 660/)).toBeNull()
    expect(screen.queryByText(/Mức nên ăn tính từ/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Góp ý này sai?" })).toBeNull()
    // Dòng món: 1,5 tô × 450 = 675
    expect(screen.getByText("1,5 tô")).toBeTruthy()
    expect(screen.getByText("675")).toBeTruthy()
  })

  it("thiếu hồ sơ: vẫn cộng tổng, nhắc điền Hồ sơ", async () => {
    serve((path) =>
      Promise.resolve(path.startsWith("/meals") ? day({ target: null }) : []),
    )
    renderPage()

    expect(await screen.findByText(/Điền chiều cao, cân nặng và năm sinh/)).toBeTruthy()
    expect(screen.getByRole("link", { name: "Hồ sơ" }).getAttribute("href")).toBe("/settings/profile")
    expect(screen.queryByRole("button", { name: "Góp ý này sai?" })).toBeNull()
  })

  it("bấm khung tổng mở tấm sửa mức ăn", async () => {
    serve((path) =>
      Promise.resolve(
        path.startsWith("/meals")
          ? day()
          : path === "/nutrition/settings"
            ? { meals: [], avoid: [], allergies: [], minKcal: 1500, target }
            : [],
      ),
    )
    renderPage()

    const edit = await screen.findByRole("button", { name: "Sửa mức ăn" })
    // Chưa mở tấm thì chưa cần cài đặt mức ăn: mỗi lần mở Thực đơn khỏi tốn thêm một lượt gọi.
    expect(api.get).not.toHaveBeenCalledWith("/nutrition/settings")
    fireEvent.click(edit)

    expect(await screen.findByRole("spinbutton", { name: "Calo" })).toHaveProperty("value", "2810")
  })

  it("thiếu hồ sơ: khung tổng vẫn mở được tấm sửa để tự đặt", async () => {
    serve((path) =>
      Promise.resolve(path.startsWith("/meals") ? day({ target: null }) : []),
    )
    renderPage()

    expect(await screen.findByRole("button", { name: "Sửa mức ăn" })).toBeTruthy()
  })

  it("chờ dữ liệu: khung chờ, không chữ", () => {
    api.get.mockImplementation(() => new Promise(() => {}))
    renderPage()

    expect(screen.getAllByRole("status", { name: "Đang tải" }).length).toBeGreaterThan(0)
    expect(screen.queryByText(/Đang tải/)).toBeNull()
  })

  it("biểu đồ mức ăn: mặc định 7 ngày, bấm chấm hiện ngày và calo, đổi sang 30 ngày", async () => {
    serve((path) => Promise.resolve(path.startsWith("/meals?") ? day() : []))
    renderPage()

    fireEvent.click(await screen.findByRole("button", { name: "30/11: 2.650 calo" }))
    expect(screen.getByRole("status").textContent).toBe("30/11: 2.650 calo")
    expect(screen.getByRole("img", { name: /mức 2.810 calo/ })).toBeTruthy()
    // Ngày chưa tích không có chấm.
    expect(screen.queryByRole("button", { name: /^29\/11/ })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "30 ngày" }))
    await waitFor(() => expect(api.get).toHaveBeenCalledWith("/meals/history?days=30"))
  })

  it("chưa tích ngày nào: một dòng nhắc thay biểu đồ", async () => {
    history = { targetKcal: 2810, days: chartDays([null, null]) }
    serve((path) => Promise.resolve(path.startsWith("/meals?") ? day() : []))
    renderPage()

    expect(await screen.findByText("Tích món đã ăn để xem biểu đồ")).toBeTruthy()
    expect(screen.queryByRole("img", { name: /Calo đã ăn/ })).toBeNull()
  })

  it("tích đã ăn thì tải lại biểu đồ", async () => {
    serve((path) => Promise.resolve(path.startsWith("/meals?") ? day() : []))
    api.patch.mockResolvedValue({ ...entry, eaten: true })
    renderPage()
    await screen.findByRole("button", { name: "30/11: 2.650 calo" })
    const calls = () => api.get.mock.calls.filter(([p]) => String(p).startsWith("/meals/history")).length
    expect(calls()).toBe(1)

    fireEvent.click(screen.getByRole("checkbox", { name: "Đã ăn Phở bò" }))

    await waitFor(() => expect(calls()).toBe(2))
  })

  it("tích đã ăn gửi PATCH eaten", async () => {
    serve((path) => Promise.resolve(path.startsWith("/meals") ? day() : []))
    api.patch.mockResolvedValue({ ...entry, eaten: true })
    renderPage()

    fireEvent.click(await screen.findByRole("checkbox", { name: "Đã ăn Phở bò" }))

    await waitFor(() => expect(api.patch).toHaveBeenCalledWith("/meals/e1", { eaten: true }))
  })

  it("tích đã ăn: dấu tích và tổng đổi ngay, server từ chối thì trả lại", async () => {
    serve((path) =>
      Promise.resolve(path.startsWith("/meals") ? day({ eaten: { kcal: 0, proteinG: 0, carbG: 0, fatG: 0 } }) : []),
    )
    let reject!: (e: Error) => void
    api.patch.mockReturnValue(new Promise((_, no) => (reject = no)))
    renderPage()
    const box = (): HTMLInputElement => screen.getByRole("checkbox", { name: "Đã ăn Phở bò" })

    fireEvent.click(await screen.findByRole("checkbox", { name: "Đã ăn Phở bò" }))

    // 1,5 tô × 450 = 675, khi server chưa trả lời.
    expect(await screen.findByText(/Đã ăn 675/)).toBeTruthy()
    expect(box().checked).toBe(true)

    reject(new Error("Mất mạng"))
    expect(await screen.findByText("Mất mạng")).toBeTruthy()
    expect(box().checked).toBe(false)
  })

  it("tích hai món liền nhau mà món đầu hỏng: chỉ món đầu trở lại, món sau còn nguyên", async () => {
    const rice = { ...entry, id: "e2", foodId: "f2", foodName: "Cơm tấm" }
    serve((path) =>
      Promise.resolve(path.startsWith("/meals") ? day({ entries: [entry, rice] }) : []),
    )
    let reject!: (e: Error) => void
    api.patch.mockReturnValueOnce(new Promise((_, no) => (reject = no))).mockReturnValue(new Promise(() => {}))
    renderPage()
    const box = (name: string): HTMLInputElement => screen.getByRole("checkbox", { name: `Đã ăn ${name}` })

    fireEvent.click(await screen.findByRole("checkbox", { name: "Đã ăn Phở bò" }))
    fireEvent.click(box("Cơm tấm"))
    await waitFor(() => expect(box("Cơm tấm").checked).toBe(true))

    reject(new Error("Mất mạng"))
    await waitFor(() => expect(box("Phở bò").checked).toBe(false))
    expect(box("Cơm tấm").checked).toBe(true)
  })

  it("tích rồi bỏ tích liền tay: màn đổi ngay, hai lời gọi đi lần lượt để máy chủ không nhận ngược thứ tự", async () => {
    serve((path) => Promise.resolve(path.startsWith("/meals") ? day() : []))
    let first!: () => void
    api.patch.mockReturnValueOnce(new Promise((ok) => (first = () => ok(entry)))).mockResolvedValue(entry)
    renderPage()
    const box = (): HTMLInputElement => screen.getByRole("checkbox", { name: "Đã ăn Phở bò" })

    fireEvent.click(await screen.findByRole("checkbox", { name: "Đã ăn Phở bò" }))
    await waitFor(() => expect(box().checked).toBe(true))
    fireEvent.click(box())
    await waitFor(() => expect(box().checked).toBe(false))
    expect(api.patch.mock.calls.map(([, body]) => body)).toEqual([{ eaten: true }])

    first()
    await waitFor(() => expect(api.patch.mock.calls.map(([, body]) => body)).toEqual([{ eaten: true }, { eaten: false }]))
  })
})
