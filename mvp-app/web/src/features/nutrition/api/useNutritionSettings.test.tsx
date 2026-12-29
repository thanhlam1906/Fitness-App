import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { useClearTarget, usePatchNutritionSettings, useSaveTarget } from "./useNutritionSettings"

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), del: vi.fn(), patch: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

const settings = { meals: ["LUNCH"], avoid: [], allergies: [], minKcal: 1500, target: null }

function setup() {
  const client = new QueryClient()
  client.setQueryData(["meals", "2026-12-29"], { date: "2026-12-29" })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

it("lưu mức tự đặt: giữ cài đặt mới, khung tổng các ngày tải lại", async () => {
  const { client, wrapper } = setup()
  api.put.mockResolvedValue(settings)
  const { result } = renderHook(() => useSaveTarget(), { wrapper })

  await result.current.mutateAsync({ kcal: 2200, proteinG: 150, fatG: 60 })

  expect(api.put).toHaveBeenCalledWith("/nutrition/settings/target", { kcal: 2200, proteinG: 150, fatG: 60 })
  expect(client.getQueryData(["nutrition-settings"])).toEqual(settings)
  expect(client.getQueryState(["meals", "2026-12-29"])?.isInvalidated).toBe(true)
})

it("về mức gợi ý: gọi xoá và tải lại khung tổng", async () => {
  const { client, wrapper } = setup()
  api.del.mockResolvedValue(settings)
  const { result } = renderHook(() => useClearTarget(), { wrapper })

  await result.current.mutateAsync()

  expect(api.del).toHaveBeenCalledWith("/nutrition/settings/target")
  expect(client.getQueryState(["meals", "2026-12-29"])?.isInvalidated).toBe(true)
})

it("sửa bữa ăn, không ăn, dị ứng: không tải lại khung tổng vì /meals không dùng tới", async () => {
  const { client, wrapper } = setup()
  api.patch.mockResolvedValue(settings)
  const { result } = renderHook(() => usePatchNutritionSettings(), { wrapper })

  await result.current.mutateAsync({ avoid: ["Thịt heo"] })

  expect(client.getQueryData(["nutrition-settings"])).toEqual(settings)
  expect(client.getQueryState(["meals", "2026-12-29"])?.isInvalidated).toBe(false)
})
