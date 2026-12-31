import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import type { StretchDay } from "@/features/stretch/types"
import { useMarkStretchDone } from "./useStretches"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

beforeEach(() => vi.resetAllMocks())

const DATE = "2026-12-30"
const day = (done: boolean): StretchDay => ({
  items: [{ slug: "e", name: "Bài e", holdSeconds: 30, perSide: false, steps: [], imageVersion: null, done }],
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

it("về Lịch lúc bài cuối đang lưu: lượt tải lại chạy trước lúc lưu xong không xoá mất tích", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(["stretches", DATE], day(false))
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const { result } = renderHook(() => useMarkStretchDone(DATE), { wrapper })

  const save = deferred<void>()
  const staleGet = deferred<StretchDay>()
  api.post.mockReturnValue(save.promise)
  api.get.mockReturnValueOnce(staleGet.promise).mockResolvedValue(day(true))

  act(() => result.current.mutate("e"))
  // Màn Lịch dựng lại, tải danh sách: máy chủ đọc bảng lúc bài cuối chưa ghi.
  const refetch = client.fetchQuery({ queryKey: ["stretches", DATE], queryFn: () => api.get(), staleTime: 0 })
  await act(async () => save.resolve())
  await waitFor(() => expect(result.current.isSuccess).toBe(true))
  staleGet.resolve(day(false))
  await refetch.catch(() => {})

  await waitFor(() => expect(client.getQueryData<StretchDay>(["stretches", DATE])!.items[0].done).toBe(true))
})
