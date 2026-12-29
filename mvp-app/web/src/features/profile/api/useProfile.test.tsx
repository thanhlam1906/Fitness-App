import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { usePatchProfile, useProfile, useSaveBodyMetric } from "./useProfile"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }))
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
    { heightCm: null, weightKg: 71.5, waistCm: null, neckCm: null, hipCm: null, measuredOn: "2026-12-24" },
    before,
  ])
})

it("lưu vòng eo ở Hồ sơ: ghép vào số đo, tải lại hồ sơ để có % mỡ mới", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 29, 9) })
  const client = new QueryClient()
  const profile = { latestBodyMetric: { heightCm: 172, weightKg: 68, measuredOn: "2026-12-20" } }
  api.get.mockResolvedValue(profile)
  api.post.mockResolvedValue(undefined)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  // Màn Hồ sơ vừa đọc hồ sơ vừa lưu số đo: hồ sơ đang được xem nên tải lại được.
  const { result } = renderHook(
    () => {
      useProfile()
      return useSaveBodyMetric(true)
    },
    { wrapper },
  )
  await vi.waitFor(() => expect(client.getQueryData(["profile"])).toBeDefined())
  api.get.mockClear()

  await result.current.mutateAsync({ waistCm: 82.5 })

  expect(api.post).toHaveBeenCalledWith("/me/body-metrics", { waistCm: 82.5 })
  await vi.waitFor(() => expect(api.get).toHaveBeenCalledWith("/me/profile"))
})

it("đổi hồ sơ hay số đo thì mức ăn gợi ý ở Hồ sơ tải lại", async () => {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const stale = () => client.getQueryState(["nutrition-settings"])?.isInvalidated
  api.post.mockResolvedValue(undefined)
  api.patch.mockResolvedValue({ gender: "F" })

  client.setQueryData(["nutrition-settings"], { target: { kcal: 2400 } })
  const metric = renderHook(() => useSaveBodyMetric(), { wrapper })
  await metric.result.current.mutateAsync({ weightKg: 60 })
  expect(stale()).toBe(true)

  client.setQueryData(["nutrition-settings"], { target: { kcal: 2400 } })
  const profile = renderHook(() => usePatchProfile(), { wrapper })
  await profile.result.current.mutateAsync({ gender: "F" })
  expect(stale()).toBe(true)
})
