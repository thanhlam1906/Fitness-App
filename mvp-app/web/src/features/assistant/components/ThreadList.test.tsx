import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ThreadList } from "./ThreadList"

const api = vi.hoisted(() => ({ get: vi.fn(), del: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

afterEach(cleanup)
beforeEach(() => {
  vi.resetAllMocks()
  api.get.mockResolvedValue([
    { id: "t1", title: "Chấm squat giúp tôi", updatedAt: "2026-11-30T08:00:00Z" },
    { id: "t2", title: "RPE là gì?", updatedAt: "2026-11-20T08:00:00Z" },
  ])
  api.del.mockResolvedValue(undefined)
})

function renderList(onOpen = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThreadList currentId="t1" onOpen={onOpen} onNew={vi.fn()} />
    </QueryClientProvider>,
  )
  return onOpen
}

describe("ThreadList", () => {
  it("hiện tiêu đề các cuộc, bấm một cuộc thì mở", async () => {
    const onOpen = renderList()
    fireEvent.click(await screen.findByText("RPE là gì?"))
    expect(onOpen).toHaveBeenCalledWith("t2")
  })

  it("xoá phải hỏi xác nhận rồi mới gọi DELETE", async () => {
    renderList()
    fireEvent.click(await screen.findByRole("button", { name: "Xoá RPE là gì?" }))
    expect(api.del).not.toHaveBeenCalled()
    expect(screen.getByText("Xoá cuộc trò chuyện này?")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Xoá" }))
    await waitFor(() => expect(api.del).toHaveBeenCalledWith("/assistant/threads/t2"))
  })

  it("đủ 20 cuộc một trang thì có nút xem cuộc cũ hơn, bấm tải trang sau", async () => {
    // code-reviewer 11-30 #2: máy chủ trả 20 cuộc mỗi trang; không có nút này thì cuộc thứ 21 không mở, không xoá được.
    const page = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `t${from + i}`, title: `Cuộc ${from + i}`, updatedAt: "2026-11-30T08:00:00Z" }))
    api.get.mockImplementation((path: string) => Promise.resolve(path.endsWith("page=1") ? page(20, 3) : page(0, 20)))
    renderList()
    fireEvent.click(await screen.findByRole("button", { name: "Xem cuộc cũ hơn" }))
    expect(await screen.findByText("Cuộc 22")).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith("/assistant/threads?page=1")
    expect(screen.queryByRole("button", { name: "Xem cuộc cũ hơn" })).not.toBeInTheDocument()
  })

  it("Huỷ ở hộp xác nhận thì không xoá", async () => {
    renderList()
    fireEvent.click(await screen.findByRole("button", { name: "Xoá RPE là gì?" }))
    fireEvent.click(screen.getByRole("button", { name: "Huỷ" }))
    expect(screen.queryByText("Xoá cuộc trò chuyện này?")).not.toBeInTheDocument()
    expect(api.del).not.toHaveBeenCalled()
  })
})
