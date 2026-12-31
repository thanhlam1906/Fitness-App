import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { BrowserRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FoodListPage } from "./FoodListPage"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

const foods = [
  { id: "1", nameVi: "Cơm tấm", portionLabel: "1 đĩa", kcal: 600, proteinG: 25, carbG: 80, fatG: 20, source: "https://a.test", active: true, kind: "MAIN" },
  { id: "2", nameVi: "Phở bò", portionLabel: "1 tô", kcal: 450, proteinG: 28, carbG: 55, fatG: 10, source: "https://b.test", active: true, kind: "MAIN", ingredients: "bánh phở, thịt bò" },
  { id: "3", nameVi: "Bánh pía", portionLabel: "1 cái", kcal: 380, proteinG: 6, carbG: 55, fatG: 15, source: "https://c.test", active: false, kind: "SWEET" },
]

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BrowserRouter>
        <FoodListPage />
      </BrowserRouter>
    </QueryClientProvider>,
  )
}

const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement

beforeEach(() => {
  vi.resetAllMocks()
  api.get.mockResolvedValue(foods)
})
afterEach(cleanup)

describe("FoodListPage (admin Món ăn)", () => {
  it("tìm không dấu, món đã xoá ghi rõ", async () => {
    renderPage()
    expect(await screen.findByText("Bánh pía (đã xoá)")).toBeTruthy()

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "com tam" } })

    expect(screen.getByText("Cơm tấm")).toBeTruthy()
    expect(screen.queryByText("Phở bò")).toBeNull()
  })

  it("thiếu nguồn, loại món hay số âm thì không gửi", async () => {
    renderPage()
    await screen.findByText("Cơm tấm")
    fireEvent.change(field("Tên món"), { target: { value: "Xôi gấc" } })
    fireEvent.change(field("Một khẩu phần là"), { target: { value: "1 gói" } })
    fireEvent.change(field("Calo"), { target: { value: "-5" } })
    fireEvent.change(field("Đạm (g)"), { target: { value: "6" } })
    fireEvent.change(field("Tinh bột (g)"), { target: { value: "60" } })
    fireEvent.change(field("Béo (g)"), { target: { value: "4" } })

    fireEvent.click(screen.getByRole("button", { name: "Lưu" }))

    expect(await screen.findByText("Cần ghi nguồn số liệu")).toBeTruthy()
    expect(screen.getByText("Chọn loại món")).toBeTruthy()
    expect(screen.getByText("Không được âm")).toBeTruthy()
    expect(api.post).not.toHaveBeenCalled()
  })

  it("thêm món mới gửi POST với số", async () => {
    api.post.mockResolvedValue({ ...foods[0], id: "9", nameVi: "Xôi gấc" })
    renderPage()
    await screen.findByText("Cơm tấm")
    fireEvent.change(field("Tên món"), { target: { value: "Xôi gấc" } })
    fireEvent.change(field("Một khẩu phần là"), { target: { value: "1 gói" } })
    fireEvent.change(field("Calo"), { target: { value: "300" } })
    fireEvent.change(field("Đạm (g)"), { target: { value: "6" } })
    fireEvent.change(field("Tinh bột (g)"), { target: { value: "60" } })
    fireEvent.change(field("Béo (g)"), { target: { value: "4" } })
    fireEvent.change(field("Nguồn số liệu"), { target: { value: "https://nguon.test" } })
    fireEvent.change(field("Loại món"), { target: { value: "MAIN" } })
    fireEvent.change(field("Nguyên liệu"), { target: { value: " gạo nếp, gấc " } })

    fireEvent.click(screen.getByRole("button", { name: "Lưu" }))

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/admin/foods", {
        nameVi: "Xôi gấc",
        portionLabel: "1 gói",
        kcal: 300,
        proteinG: 6,
        carbG: 60,
        fatG: 4,
        source: "https://nguon.test",
        kind: "MAIN",
        ingredients: "gạo nếp, gấc",
      }),
    )
  })

  it("bấm một món thì sửa bằng PUT", async () => {
    api.put.mockResolvedValue(foods[1])
    renderPage()
    fireEvent.click(await screen.findByText("Phở bò"))
    expect(field("Tên món").value).toBe("Phở bò")
    expect(field("Loại món").value).toBe("MAIN")
    expect(field("Nguyên liệu").value).toBe("bánh phở, thịt bò")
    fireEvent.change(field("Calo"), { target: { value: "460" } })

    fireEvent.click(screen.getByRole("button", { name: "Lưu" }))

    await waitFor(() => expect(api.put).toHaveBeenCalledWith("/admin/foods/2", expect.objectContaining({ kcal: 460 })))
  })
})
