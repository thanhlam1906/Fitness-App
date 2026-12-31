import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it } from "vitest"
import type { Stretch } from "@/features/stretch/types"
import { StretchBlock } from "./StretchBlock"

afterEach(cleanup)

const DATE = "2026-12-30"
const s = (slug: string, done: boolean): Stretch => ({
  slug, name: "Bài " + slug, holdSeconds: 30, perSide: true, steps: [], imageVersion: null, done,
})

function open(items: Stretch[]) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  client.setQueryData(["stretches", DATE], { items })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StretchBlock date={DATE} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it("chưa giãn bài nào: nút Bắt đầu mở bài 1, không có tích", () => {
  open([s("a", false), s("b", false), s("c", false)])
  expect(screen.getByRole("link", { name: "Bắt đầu" })).toHaveAttribute("href", `/stretch/${DATE}?bai=0`)
  expect(screen.queryByLabelText("Đã giãn")).toBeNull()
})

it("thoát giữa chừng sau 2 bài: 2 bài có tích, Tiếp tục mở thẳng bài 3", () => {
  open([s("a", true), s("b", true), s("c", false)])
  expect(screen.getByRole("link", { name: "Tiếp tục" })).toHaveAttribute("href", `/stretch/${DATE}?bai=2`)
  expect(screen.getAllByLabelText("Đã giãn")).toHaveLength(2)
})

it("giãn xong hết: mọi bài có tích, Làm lại từ bài 1", () => {
  open([s("a", true), s("b", true), s("c", true)])
  expect(screen.getByRole("link", { name: "Làm lại" })).toHaveAttribute("href", `/stretch/${DATE}?bai=0`)
  expect(screen.getAllByLabelText("Đã giãn")).toHaveLength(3)
})
