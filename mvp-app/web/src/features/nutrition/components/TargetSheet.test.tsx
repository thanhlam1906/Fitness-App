import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, expect, it, vi } from "vitest"
import type { NutritionSettings, NutritionTarget } from "@/features/nutrition/types"
import { TargetSheet } from "./TargetSheet"

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const suggested = { kcal: 2400, proteinG: 130, carbG: 319, fatG: 67 }

function target(t: Partial<NutritionTarget> = {}): NutritionTarget {
  return { kcal: 2200, proteinG: 150, carbG: 265, fatG: 60, custom: true, suggested, basis: null, ...t }
}

function settings(s: Partial<NutritionSettings> = {}): NutritionSettings {
  return { meals: ["BREAKFAST", "LUNCH", "DINNER", "SNACK"], avoid: [], allergies: [], minKcal: 1200, target: target(), ...s }
}

async function open(s: NutritionSettings) {
  api.get.mockResolvedValue(s)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TargetSheet open onClose={() => {}} />
    </QueryClientProvider>,
  )
  return screen.findByRole("spinbutton", { name: "Calo" })
}

const type = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("spinbutton", { name }), { target: { value } })

it("hiện số gợi ý dưới từng ô", async () => {
  await open(settings())
  expect(screen.getByText("Gợi ý 2.400")).toBeTruthy()
  expect(screen.getByText("Gợi ý 130")).toBeTruthy()
  expect(screen.getByText("Gợi ý 67")).toBeTruthy()
})

it("tinh bột tính ngay khi gõ", async () => {
  await open(settings({ target: null }))
  type("Calo", "2200")
  type("Đạm", "150")
  type("Béo", "60")
  expect(screen.getByText("265 g")).toBeTruthy()
})

it("dưới sàn thì báo lỗi, tắt nút Lưu", async () => {
  await open(settings({ minKcal: 1500 }))
  type("Calo", "1300")
  expect(screen.getByText("Tối thiểu 1.500 calo")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Lưu" })).toHaveProperty("disabled", true)
})

it("mở lại khi số tự đặt đã dưới sàn mới thì thấy lỗi ngay", async () => {
  await open(settings({ minKcal: 1500, target: target({ kcal: 1300 }) }))
  expect(screen.getByText("Tối thiểu 1.500 calo")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Lưu" })).toHaveProperty("disabled", true)
})

it("quá trần thì báo lỗi", async () => {
  await open(settings())
  type("Calo", "6500")
  expect(screen.getByText("Tối đa 6.000 calo")).toBeTruthy()
})

it("đạm và béo vượt số calo thì báo lỗi", async () => {
  await open(settings())
  type("Calo", "1500")
  type("Đạm", "300")
  type("Béo", "100")
  expect(screen.getByText("Đạm và béo đã vượt số calo")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Lưu" })).toHaveProperty("disabled", true)
})

it("nút Về mức gợi ý chỉ có khi đang tự đặt, bấm thì xoá số tự đặt", async () => {
  await open(settings({ target: target({ custom: false }) }))
  expect(screen.queryByRole("button", { name: "Về mức gợi ý" })).toBeNull()
  cleanup()

  await open(settings())
  api.del.mockResolvedValue(settings({ target: target({ custom: false }) }))
  fireEvent.click(screen.getByRole("button", { name: "Về mức gợi ý" }))
  await vi.waitFor(() => expect(api.del).toHaveBeenCalledWith("/nutrition/settings/target"))
})

it("chưa có gợi ý thì không có dòng gợi ý, vẫn tự đặt được", async () => {
  await open(settings({ target: null }))
  expect(screen.queryByText(/Gợi ý/)).toBeNull()
  type("Calo", "2200")
  type("Đạm", "150")
  type("Béo", "60")
  api.put.mockResolvedValue(settings())
  fireEvent.click(screen.getByRole("button", { name: "Lưu" }))
  await vi.waitFor(() =>
    expect(api.put).toHaveBeenCalledWith("/nutrition/settings/target", { kcal: 2200, proteinG: 150, fatG: 60 }),
  )
})

it("tự đặt khi chưa đủ hồ sơ: không có gợi ý nên không có nút Về mức gợi ý", async () => {
  await open(settings({ target: target({ suggested: null }) }))
  expect(screen.queryByRole("button", { name: "Về mức gợi ý" })).toBeNull()
})
