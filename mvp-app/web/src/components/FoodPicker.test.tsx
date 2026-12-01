import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { FoodPicker } from "./FoodPicker"

beforeAll(() => {
  // jsdom chưa có showModal/close của <dialog>.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})
afterEach(cleanup)

const foods = [
  { id: "1", nameVi: "Phở bò", portionLabel: "1 tô", kcal: 450 },
  { id: "2", nameVi: "Phở gà", portionLabel: "1 tô", kcal: 380 },
  { id: "3", nameVi: "Cơm tấm", portionLabel: "1 đĩa", kcal: 600 },
]

describe("FoodPicker", () => {
  it("gõ không dấu vẫn ra món, bấm thì chọn", () => {
    const onPick = vi.fn()
    render(<FoodPicker open title="Thêm vào bữa tối" foods={foods} onClose={() => {}} onPick={onPick} />)

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "pho bo" } })

    expect(screen.queryByText("Phở gà")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /Phở bò/ }))
    expect(onPick).toHaveBeenCalledWith(foods[0])
  })

  it("chờ danh sách thì hiện khung chờ, không chữ", () => {
    render(<FoodPicker open title="Thêm món" foods={undefined} onClose={() => {}} onPick={() => {}} />)

    expect(screen.getByRole("status", { name: "Đang tải" })).toBeTruthy()
    expect(screen.queryByText(/Đang tải/)).toBeNull()
  })

  it("không có món khớp thì nói rõ", () => {
    render(<FoodPicker open title="Thêm món" foods={foods} onClose={() => {}} onPick={() => {}} />)

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "pizza" } })

    expect(screen.getByText(/Không có món nào khớp/)).toBeTruthy()
  })
})
