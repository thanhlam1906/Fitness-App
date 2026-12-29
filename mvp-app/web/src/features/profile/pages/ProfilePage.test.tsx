import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { BrowserRouter } from "react-router"
import { afterEach, beforeAll, expect, it, vi } from "vitest"
import type { NutritionSettings } from "@/features/nutrition/types"
import type { Profile } from "@/features/profile/types"
import { ProfilePage } from "./ProfilePage"

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() }))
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
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

function profile(p: Partial<Profile> = {}): Profile {
  return {
    fullName: "Minh Anh",
    goal: "MUSCLE",
    experience: "NEW",
    sessionsPerWeek: 3,
    equipment: [],
    birthYear: 1995,
    gender: "M",
    disclaimerAt: null,
    onboardingStep: "DONE",
    latestBodyMetric: { heightCm: 172, weightKg: 68, waistCm: null, neckCm: null, hipCm: null, measuredOn: "2026-12-20" },
    bodyFat: { pct: null, status: "MISSING" },
    ...p,
  }
}

const settings: NutritionSettings = {
  meals: ["BREAKFAST", "LUNCH", "DINNER", "SNACK"],
  avoid: [],
  allergies: [],
  minKcal: 1500,
  target: {
    kcal: 2200,
    proteinG: 150,
    carbG: 265,
    fatG: 60,
    custom: true,
    suggested: { kcal: 2400, proteinG: 130, carbG: 319, fatG: 67 },
    basis: null,
  },
}

async function renderPage(p: Profile = profile(), s: NutritionSettings = settings) {
  api.get.mockImplementation((path: string) => Promise.resolve(path === "/me/profile" ? p : s))
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BrowserRouter>
        <ProfilePage />
      </BrowserRouter>
    </QueryClientProvider>,
  )
  await screen.findByText("Chỉ số cơ thể")
}

/** Giá trị của một dòng: chữ mờ bên phải tên dòng. */
const valueOf = (label: string) => screen.getByText(label).nextElementSibling?.textContent

it("bốn nhóm đúng thứ tự", async () => {
  await renderPage()
  expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "Chỉ số cơ thể",
    "Thông tin cá nhân",
    "Dinh dưỡng",
    "Tập luyện",
  ])
})

it("vòng mông chỉ hiện với nữ", async () => {
  await renderPage(profile({ gender: "F" }))
  expect(screen.getByText("Vòng mông")).toBeTruthy()
  cleanup()

  await renderPage(profile({ gender: "M" }))
  expect(screen.queryByText("Vòng mông")).toBeNull()
})

it("dòng mỡ cơ thể theo trạng thái", async () => {
  const cases: [Profile["bodyFat"], string][] = [
    [{ pct: 15, status: "OK" }, "15%"],
    [{ pct: null, status: "MISSING" }, "—"],
    [{ pct: null, status: "NEED_GENDER" }, "Cần giới tính"],
    [{ pct: null, status: "OUT_OF_RANGE" }, "Kiểm lại số đo"],
  ]
  for (const [bodyFat, text] of cases) {
    await renderPage(profile({ bodyFat }))
    expect(valueOf("Mỡ cơ thể")).toBe(text)
    cleanup()
  }
})

it("mỡ cơ thể chỉ đọc, không bấm được", async () => {
  await renderPage()
  expect(screen.queryByRole("button", { name: /Mỡ cơ thể/ })).toBeNull()
})

it("chưa đo vòng eo thì hiện Chưa đo, Không ăn rỗng thì Chưa có", async () => {
  await renderPage()
  expect(valueOf("Vòng eo")).toBe("Chưa đo")
  expect(valueOf("Không ăn")).toBe("Chưa có")
  expect(valueOf("Bữa ăn")).toBe("Sáng, trưa, tối, phụ")
})

it("dòng mức ăn chỉ có số calo", async () => {
  await renderPage()
  expect(valueOf("Mức ăn mỗi ngày")).toBe("2.200 calo")
  expect(screen.queryByText(/Tự đặt/)).toBeNull()
  expect(screen.queryByText(/Gợi ý/)).toBeNull()
})

it("bấm Không ăn mở tấm có ô thêm, thêm là lưu", async () => {
  await renderPage()
  fireEvent.click(screen.getByRole("button", { name: /Không ăn/ }))

  const sheet = screen.getByRole("dialog", { name: "Không ăn" })
  api.patch.mockResolvedValue({ ...settings, avoid: ["Thịt heo"] })
  fireEvent.change(within(sheet).getByRole("textbox"), { target: { value: "  Thịt heo " } })
  fireEvent.click(within(sheet).getByRole("button", { name: "Thêm" }))

  await vi.waitFor(() => expect(api.patch).toHaveBeenCalledWith("/nutrition/settings", { avoid: ["Thịt heo"] }))
  expect(await within(sheet).findByRole("button", { name: "Xoá Thịt heo" })).toBeTruthy()
  // Bấm chuột vào "Thêm" thì con trỏ vẫn ở ô nhập để gõ tiếp mục sau.
  expect(document.activeElement).toBe(within(sheet).getByRole("textbox"))
})

it("bữa ăn không cho tắt bữa cuối", async () => {
  await renderPage(profile(), { ...settings, meals: ["LUNCH"] })
  fireEvent.click(screen.getByRole("button", { name: /Bữa ăn/ }))

  const sheet = screen.getByRole("dialog", { name: "Bữa ăn" })
  expect(within(sheet).getByRole("checkbox", { name: "Bữa trưa" })).toHaveProperty("disabled", true)
  expect(within(sheet).getByRole("checkbox", { name: "Bữa sáng" })).toHaveProperty("disabled", false)
})

it("chọn giới tính là lưu rồi đóng tấm", async () => {
  await renderPage()
  api.patch.mockResolvedValue(profile({ gender: "F" }))
  fireEvent.click(screen.getByRole("button", { name: /Giới tính/ }))
  fireEvent.click(within(screen.getByRole("dialog", { name: "Giới tính" })).getByRole("radio", { name: "Nữ" }))

  await vi.waitFor(() => expect(api.patch).toHaveBeenCalledWith("/me/profile", { gender: "F" }))
  expect(await screen.findByText("Vòng mông")).toBeTruthy()
  expect(screen.queryByRole("dialog", { name: "Giới tính" })).toBeNull()
})

it("đổi họ tên", async () => {
  await renderPage()
  api.patch.mockResolvedValue(profile({ fullName: "Lan" }))
  fireEvent.click(screen.getByRole("button", { name: /Họ tên/ }))
  const sheet = screen.getByRole("dialog", { name: "Họ tên" })
  const input = within(sheet).getByRole("textbox")
  fireEvent.change(input, { target: { value: " Lan " } })
  fireEvent.submit(input.closest("form")!)

  await vi.waitFor(() => expect(api.patch).toHaveBeenCalledWith("/me/profile", { fullName: "Lan" }))
})
