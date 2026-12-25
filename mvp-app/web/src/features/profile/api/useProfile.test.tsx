import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { useSaveBodyMetric } from "./useProfile"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

afterEach(() => vi.useRealTimers())

it("lưu cân nặng: hồ sơ và lịch sử có số mới ngay, giữ chiều cao cũ, đo lại trong ngày là ghi đè", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 9) })
  const client = new QueryClient()
  const before = { heightCm: 170, weightKg: 70, measuredOn: "2026-12-20" }
  client.setQueryData(["profile"], { fullName: "Lâm", latestBodyMetric: before })
  client.setQueryData(["body-metrics"], [before])
  api.post.mockResolvedValue(undefined)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useSaveBodyMetric(), { wrapper })

  await result.current.mutateAsync({ weightKg: 71 })
  await result.current.mutateAsync({ weightKg: 71.5 })

  expect(client.getQueryData(["profile"])).toMatchObject({
    latestBodyMetric: { heightCm: 170, weightKg: 71.5, measuredOn: "2026-12-24" },
  })
  expect(client.getQueryData(["body-metrics"])).toEqual([
    { heightCm: null, weightKg: 71.5, measuredOn: "2026-12-24" },
    before,
  ])
})
