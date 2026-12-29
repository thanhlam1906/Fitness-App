import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, expect, it, vi } from "vitest"
import { MeasureSheet } from "./MeasureSheet"

const api = vi.hoisted(() => ({ post: vi.fn() }))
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

function open(kind: "waist" | "neck" | "hip", gender: string | null, onClose = () => {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeasureSheet kind={kind} gender={gender} initial={null} open onClose={onClose} />
    </QueryClientProvider>,
  )
}

it("vòng eo của nam và chưa nói giới tính: quấn ngang rốn", () => {
  open("waist", "M")
  expect(screen.getByText(/ngang rốn/)).toBeTruthy()
  cleanup()
  open("waist", null)
  expect(screen.getByText(/ngang rốn/)).toBeTruthy()
})

it("vòng eo của nữ: quấn chỗ nhỏ nhất của eo", () => {
  open("waist", "F")
  expect(screen.getByText(/chỗ nhỏ nhất của eo/)).toBeTruthy()
  expect(screen.queryByText(/ngang rốn/)).toBeNull()
})

it("lưu vòng cổ gửi đúng trường rồi đóng", async () => {
  const onClose = vi.fn()
  open("neck", "M", onClose)
  api.post.mockResolvedValue(undefined)
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "38" } })
  fireEvent.click(screen.getByRole("button", { name: "Lưu" }))

  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(api.post).toHaveBeenCalledWith("/me/body-metrics", { neckCm: 38 })
})

it("ngoài khoảng thì không cho lưu", () => {
  open("neck", "M")
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "90" } })
  expect(screen.getByRole("button", { name: "Lưu" })).toHaveProperty("disabled", true)
})

it("Enter trong ô là lưu", async () => {
  const onClose = vi.fn()
  open("waist", "M", onClose)
  api.post.mockResolvedValue(undefined)
  const input = screen.getByRole("spinbutton")
  fireEvent.change(input, { target: { value: "82" } })
  // jsdom không tự gửi form khi bấm Enter: gửi form chứa ô nhập là đúng điều trình duyệt làm.
  fireEvent.submit(input.closest("form")!)

  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(api.post).toHaveBeenCalledWith("/me/body-metrics", { waistCm: 82 })
})

it("số lệch bước vẫn lưu được, không để trình duyệt chặn bằng câu báo tiếng Anh", async () => {
  const onClose = vi.fn()
  open("waist", "M", onClose)
  api.post.mockResolvedValue(undefined)
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "82.3" } })
  fireEvent.click(screen.getByRole("button", { name: "Lưu" }))

  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(api.post).toHaveBeenCalledWith("/me/body-metrics", { waistCm: 82.3 })
})
