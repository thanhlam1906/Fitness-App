import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { ApiError } from "@/api/client"
import { useLogMeal } from "./useFoodPhoto"
import { threadKey } from "./useThreads"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

it("món đã được thêm ở tab hay máy khác: tải lại cuộc trò chuyện để thẻ hiện Đã thêm", async () => {
  const client = new QueryClient()
  client.setQueryData(threadKey("t1"), { id: "t1", title: "", messages: [], pendingReviews: [] })
  client.setQueryData(["meals", "2026-12-25"], { entries: [] })
  api.post.mockRejectedValue(new ApiError(409, "Đã ghi các món này rồi"))
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useLogMeal("t1", "2026-12-25"), { wrapper })

  await act(async () => {
    await result.current.mutateAsync({ messageId: "m1", meal: "DINNER", items: [] }).catch(() => {})
  })

  expect(client.getQueryState(threadKey("t1"))?.isInvalidated).toBe(true)
  expect(client.getQueryState(["meals", "2026-12-25"])?.isInvalidated).toBe(true)
})
