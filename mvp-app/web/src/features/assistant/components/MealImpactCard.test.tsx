import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { MealImpact } from "@/features/assistant/types"
import { MealImpactCard } from "./MealImpactCard"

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

const pho = { foodId: "f1", nameVi: "Phở bò", portionLabel: "1 tô", servings: 1, kcal: 450, proteinG: 28, carbG: 55, fatG: 10 }
const ga = { id: "f2", nameVi: "Phở gà", portionLabel: "1 tô", kcal: 380, proteinG: 28, carbG: 48, fatG: 8, source: "", active: true }
const target = {
  kcal: 2810,
  proteinG: 126,
  carbG: 401,
  fatG: 78,
  custom: false,
  suggested: null,
  basis: { weightKg: 70, heightCm: 175, age: 30, gender: "MALE", sessionsPerWeek: 4, goal: "MUSCLE", activityFactor: 1.55, goalFactor: 1.1, formula: "MIFFLIN" as const, bodyFatPct: null },
}

function impact(overrides: Partial<MealImpact> = {}): MealImpact {
  return {
    date: "2026-12-01",
    items: [pho],
    before: { kcal: 2150, proteinG: 98, carbG: 262, fatG: 71 },
    after: { kcal: 2600, proteinG: 126, carbG: 317, fatG: 81 },
    target,
    loggedMeal: null,
    unknownNames: [],
    ...overrides,
  }
}

function renderCard(i: MealImpact) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MealImpactCard impact={i} messageId="m1" threadId="t1" />
    </QueryClientProvider>,
  )
}

const caloRow = () => within(screen.getByRole("row", { name: /Calo/ }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(2026, 11, 1, 12, 0))
  api.get.mockResolvedValue([ga])
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

describe("MealImpactCard", () => {
  it("đổi khẩu phần 1 → 2 thì số sau tăng đúng", () => {
    renderCard(impact())
    expect(caloRow().getByText("2.600")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Thêm nửa khẩu phần" }))
    fireEvent.click(screen.getByRole("button", { name: "Thêm nửa khẩu phần" }))

    // 2.150 + 2 × 450
    expect(caloRow().getByText("3.050")).toBeTruthy()
    expect(screen.getByText(/Vượt 240 calo/)).toBeTruthy()
  })

  it("Đổi mở khung tìm món, chọn xong thì thay món", async () => {
    renderCard(impact())
    fireEvent.click(screen.getByRole("button", { name: "Đổi Phở bò" }))
    fireEvent.click(await screen.findByRole("button", { name: /Phở gà/ }))

    expect(screen.queryByText("Phở bò")).toBeNull()
    // 2.150 + 380
    expect(caloRow().getByText("2.530")).toBeTruthy()
  })

  it("Thêm vào thực đơn hôm nay gửi bữa chọn sẵn theo giờ và món hiện tại", async () => {
    api.post.mockResolvedValue({ kind: "MEAL_IMPACT" })
    renderCard(impact())
    expect(screen.getByRole("radio", { name: "Trưa" }).getAttribute("aria-checked")).toBe("true")

    fireEvent.click(screen.getByRole("button", { name: "Thêm vào thực đơn hôm nay" }))

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/assistant/messages/m1/meal", {
        meal: "LUNCH",
        items: [{ foodId: "f1", servings: 1 }],
      }),
    )
  })

  it("đã ghi thì thu gọn, không ghi lần hai", () => {
    renderCard(impact({ loggedMeal: "LUNCH" }))

    expect(screen.getByText("Đã thêm vào bữa trưa")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Thêm vào thực đơn hôm nay" })).toBeNull()
  })

  it("đã ghi sau khi đổi món: hiện món thật đã ghi", () => {
    const ghi = { ...pho, foodId: "f2", nameVi: "Phở gà", servings: 2, kcal: 380 }
    renderCard(impact({ loggedMeal: "DINNER", loggedItems: [ghi] }))

    expect(screen.getByText("Phở gà")).toBeTruthy()
    expect(screen.queryByText("Phở bò")).toBeNull()
    expect(screen.getByText("Đã thêm vào bữa tối")).toBeTruthy()
  })

  it("món chưa có trong danh sách: hiện tên AI thấy và nút Chọn món", async () => {
    renderCard(impact({ items: [], after: { kcal: 2150, proteinG: 98, carbG: 262, fatG: 71 }, unknownNames: ["Bánh pía"] }))
    expect(screen.queryByRole("button", { name: "Thêm vào thực đơn hôm nay" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Chọn món" }))
    fireEvent.click(await screen.findByRole("button", { name: /Phở gà/ }))

    expect(screen.getByRole("button", { name: "Thêm vào thực đơn hôm nay" })).toBeTruthy()
  })
})
