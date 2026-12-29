import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { MealPlan, MealPlanLine } from "@/features/assistant/types"
import { MealPlanCard } from "./MealPlanCard"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

function line(nameVi: string, meal: MealPlanLine["meal"], servings = 1, entryId: string | null = null): MealPlanLine {
  return { entryId, foodId: `f-${nameVi}`, meal, nameVi, portionLabel: "1 đĩa", servings, kcal: 500, proteinG: 30, carbG: 60, fatG: 15 }
}

function day(date: string, overrides: Partial<MealPlan["days"][number]> = {}): MealPlan["days"][number] {
  return {
    date,
    kept: [],
    added: [line("Cơm tấm", "LUNCH"), line("Ức gà hầm bỏ da", "DINNER", 1.5)],
    removed: [],
    total: { kcal: 2350, proteinG: 152, carbG: 262, fatG: 57 },
    target: { kcal: 2400, proteinG: 150, carbG: 265, fatG: 60 },
    ...overrides,
  }
}

function plan(overrides: Partial<MealPlan> = {}): MealPlan {
  return { status: "PROPOSED", from: "2026-12-29", to: "2026-12-29", allergyNote: false, days: [day("2026-12-29")], ...overrides }
}

const WEEK = plan({
  to: "2027-01-04",
  days: ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"].map((d) => day(d)),
})

function renderCard(p: MealPlan) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <MealPlanCard plan={p} messageId="m1" threadId="t1" />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const dayRow = (label: string) => screen.getByRole("button", { name: new RegExp(label) })

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(2026, 11, 29, 12, 0))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("MealPlanCard", () => {
  it("tieuDe", () => {
    renderCard(plan())
    expect(screen.getByText("Thực đơn hôm nay")).toBeTruthy()
    cleanup()
    renderCard(plan({ from: "2026-12-30", to: "2026-12-30", days: [day("2026-12-30")] }))
    expect(screen.getByText("Thực đơn ngày mai")).toBeTruthy()
    cleanup()
    renderCard(WEEK)
    expect(screen.getByText("Thực đơn 29/12 tới 4/1")).toBeTruthy()
  })

  it("motNgay_moSan", () => {
    renderCard(plan())
    expect(dayRow("T3 29/12").textContent).toContain("2.350 / 2.400 calo")
    expect(dayRow("T3 29/12").getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByText("Cơm tấm")).toBeTruthy()
    expect(screen.getByText("Trưa")).toBeTruthy()
    expect(screen.getByText("1,5 phần")).toBeTruthy()
    expect(screen.getByText("152 / 150 g")).toBeTruthy()
  })

  // Mockup màn 5, 6: thẻ đã cũ hay đã thêm chỉ còn dòng ngày, không mở dài cả thực đơn.
  it("motNgay_daCuHayDaThem_gapLai", () => {
    renderCard(plan({ status: "SUPERSEDED" }))
    expect(screen.queryByText("Cơm tấm")).toBeNull()
    cleanup()
    renderCard(plan({ status: "APPLIED" }))
    expect(screen.queryByText("Cơm tấm")).toBeNull()
  })

  it("nhieuNgay_gapSan_bamMo", () => {
    renderCard(WEEK)
    expect(screen.queryByText("Cơm tấm")).toBeNull()
    expect(dayRow("CN 3/1").textContent).toContain("2.350 / 2.400 calo")
    fireEvent.click(dayRow("T5 31/12"))
    expect(dayRow("T5 31/12").getAttribute("aria-expanded")).toBe("true")
    expect(screen.getByText("Cơm tấm")).toBeTruthy()
  })

  it("monThem_co_cong", () => {
    renderCard(plan())
    expect(screen.getByText("Cơm tấm").closest("li")?.textContent).toMatch(/^\+/)
  })

  it("monBo_gachNgang", () => {
    renderCard(plan({ days: [day("2026-12-29", { removed: [line("Trà sữa", "SNACK", 1, "e1")] })] }))
    expect(screen.getByText("Trà sữa").closest("li")?.className).toContain("line-through")
    // Mockup màn 6: thẻ có món bỏ là sửa thực đơn đang có.
    expect(screen.getByRole("button", { name: "Đồng ý, cập nhật thực đơn" })).toBeTruthy()
  })

  it("monGiu_mo", () => {
    renderCard(plan({ days: [day("2026-12-29", { kept: [line("Phở gà", "BREAKFAST", 1, "e2")] })] }))
    const kept = screen.getByText("Phở gà").closest("li")
    expect(kept?.className).toContain("text-[var(--color-text-muted)]")
    expect(kept?.className).not.toContain("line-through")
  })

  it("diUng_hienDongNhac", () => {
    renderCard(plan({ allergyNote: true }))
    expect(screen.getByText("Bạn có ghi dị ứng, nhớ xem lại thành phần món.")).toBeTruthy()
    cleanup()
    renderCard(plan())
    expect(screen.queryByText("Bạn có ghi dị ứng, nhớ xem lại thành phần món.")).toBeNull()
  })

  it("trangThai", () => {
    renderCard(plan())
    expect(screen.getByRole("button", { name: "Đồng ý, thêm vào thực đơn" })).toBeTruthy()
    cleanup()
    renderCard(plan({ status: "APPLIED" }))
    expect(screen.getByText("Đã thêm vào thực đơn")).toBeTruthy()
    expect(screen.getByRole("link", { name: "Xem thực đơn" }).getAttribute("href")).toBe("/meals?date=2026-12-29")
    expect(screen.queryByRole("button", { name: /Đồng ý/ })).toBeNull()
    cleanup()
    renderCard(plan({ status: "SUPERSEDED" }))
    expect(screen.getByText("Đã có đề xuất mới")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Đồng ý/ })).toBeNull()
  })

  it("bamDongY_goiApi", async () => {
    api.post.mockResolvedValue({ kind: "MEAL_PLAN", mealPlan: plan({ status: "APPLIED" }) })
    renderCard(plan())
    fireEvent.click(screen.getByRole("button", { name: "Đồng ý, thêm vào thực đơn" }))
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/assistant/messages/m1/meal-plan", undefined))
  })

  it("bamDongY_loi409_hienCauServer", async () => {
    api.post.mockRejectedValue(new Error("Thực đơn đã thay đổi, nhờ trợ lý lên lại giúp bạn"))
    renderCard(plan())
    fireEvent.click(screen.getByRole("button", { name: "Đồng ý, thêm vào thực đơn" }))
    expect(await screen.findByText("Thực đơn đã thay đổi, nhờ trợ lý lên lại giúp bạn")).toBeTruthy()
  })
})
