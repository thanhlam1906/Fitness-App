import { MutationObserver, QueryClient } from "@tanstack/react-query"
import type { NutritionSettings } from "@/features/nutrition/types"
import { api } from "~/api/client"
import { clearTargetOptions, patchSettingsOptions, saveTargetOptions } from "./useNutritionSettings"

jest.mock("~/api/client", () => ({ api: { get: jest.fn(), put: jest.fn(), patch: jest.fn(), del: jest.fn() } }))
const put = api.put as jest.Mock
const del = api.del as jest.Mock
const patch = api.patch as jest.Mock

const settings = {
  meals: ["LUNCH"],
  avoid: [],
  allergies: [],
  minKcal: 1500,
  target: null,
} as unknown as NutritionSettings
/** gcTime vô hạn: không để lại bộ hẹn giờ dọn dữ liệu giữ jest chạy thêm 5 phút. */
const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })

it("lưu mức ăn: ghi cài đặt mới vào cache, khung tổng mọi ngày tải lại", async () => {
  put.mockResolvedValue(settings)
  const client = newClient()
  client.setQueryData(["meals", "2026-12-29"], { entries: [] })

  await new MutationObserver(client, saveTargetOptions(client)).mutate({ kcal: 2200, proteinG: 150, fatG: 60 })

  expect(put).toHaveBeenCalledWith("/nutrition/settings/target", { kcal: 2200, proteinG: 150, fatG: 60 })
  expect(client.getQueryData(["nutrition-settings"])).toBe(settings)
  expect(client.getQueryState(["meals", "2026-12-29"])?.isInvalidated).toBe(true)
})

it("về mức gợi ý và sửa bữa ăn gọi đúng endpoint", async () => {
  del.mockResolvedValue(settings)
  patch.mockResolvedValue(settings)
  const client = newClient()

  await new MutationObserver(client, clearTargetOptions(client)).mutate(undefined)
  await new MutationObserver(client, patchSettingsOptions(client)).mutate({ meals: ["LUNCH"] })

  expect(del).toHaveBeenCalledWith("/nutrition/settings/target")
  expect(patch).toHaveBeenCalledWith("/nutrition/settings", { meals: ["LUNCH"] })
})

it("sửa bữa ăn, không ăn, dị ứng: không tải lại khung tổng vì /meals không dùng tới", async () => {
  patch.mockResolvedValue(settings)
  const client = newClient()
  client.setQueryData(["meals", "2026-12-29"], { entries: [] })

  await new MutationObserver(client, patchSettingsOptions(client)).mutate({ avoid: ["Thịt heo"] })

  expect(client.getQueryData(["nutrition-settings"])).toBe(settings)
  expect(client.getQueryState(["meals", "2026-12-29"])?.isInvalidated).toBe(false)
})
