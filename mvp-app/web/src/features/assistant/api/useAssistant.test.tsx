import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { threadKey } from "./useThreads"
import { useAssistant } from "./useAssistant"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

vi.mock("@/features/assistant/utils/currentThread", () => ({ getCurrentThread: () => "t1", setCurrentThread: vi.fn() }))

beforeEach(() => vi.resetAllMocks())

describe("useAssistant", () => {
  it("câu thứ hai trong cùng cuộc vẫn tải lại cuộc từ máy chủ dù bản cũ còn mới", async () => {
    // Thử thật 11-30: main.tsx đặt staleTime 30 s, câu thứ hai gửi trong 30 s thì fetchQuery trả bản cũ, câu hỏi
    // và câu trả lời mới không hiện tới khi tải lại trang.
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })
    client.setQueryData(threadKey("t1"), { id: "t1", messages: ["cũ"], pendingReviews: [] })
    const fresh = { id: "t1", messages: ["cũ", "bài squat", "thẻ chọn bài"], pendingReviews: [] }
    api.post.mockResolvedValue({ threadId: "t1" })
    api.get.mockResolvedValue(fresh)
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    const { result } = renderHook(() => useAssistant(), { wrapper })

    await result.current.mutateAsync({ question: "bài squat", threadId: "t1" })

    expect(api.get).toHaveBeenCalledWith("/assistant/threads/t1")
    expect(client.getQueryData(threadKey("t1"))).toEqual(fresh)
  })
})
