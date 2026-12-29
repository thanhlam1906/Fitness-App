// Bản mobile của web/src/features/nutrition/api/useNutritionSettings.ts: cùng khoá query, cùng endpoint. Tuỳ chọn của
// mutation tách khỏi hook để test được không cần dựng màn, như useMeals.
import {
  mutationOptions,
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type { NutritionSettings } from "@/features/nutrition/types"
import { api } from "~/api/client"

const settingsKey = ["nutrition-settings"] as const

export const nutritionSettingsQuery = queryOptions({
  queryKey: settingsKey,
  queryFn: () => api.get<NutritionSettings>("/nutrition/settings"),
})

export function useNutritionSettings() {
  return useQuery(nutritionSettingsQuery)
}

/**
 * Máy chủ trả cài đặt sau khi sửa: ghi thẳng vào cache. Đổi mức ăn thì khung tổng mọi ngày tải lại; bữa ăn, không ăn,
 * dị ứng không có trong /meals nên khỏi tải lại cả tuần mỗi lần thêm một mục (Hồ sơ nằm trên tab Thực đơn đang mở).
 */
function settingsMutation<V>(client: QueryClient, fn: (v: V) => Promise<NutritionSettings>, refreshMeals: boolean) {
  return mutationOptions({
    mutationFn: fn,
    onSuccess: (settings: NutritionSettings) => {
      client.setQueryData(settingsKey, settings)
      if (refreshMeals) void client.invalidateQueries({ queryKey: ["meals"] })
    },
  })
}

export const saveTargetOptions = (client: QueryClient) =>
  settingsMutation(
    client,
    (t: { kcal: number; proteinG: number; fatG: number }) =>
      api.put<NutritionSettings>("/nutrition/settings/target", t),
    true,
  )

export const clearTargetOptions = (client: QueryClient) =>
  settingsMutation(client, () => api.del<NutritionSettings>("/nutrition/settings/target"), true)

export const patchSettingsOptions = (client: QueryClient) =>
  settingsMutation(
    client,
    (p: Partial<Pick<NutritionSettings, "meals" | "avoid" | "allergies">>) =>
      api.patch<NutritionSettings>("/nutrition/settings", p),
    false,
  )

export function useSaveTarget() {
  return useMutation(saveTargetOptions(useQueryClient()))
}

export function useClearTarget() {
  return useMutation(clearTargetOptions(useQueryClient()))
}

export function usePatchNutritionSettings() {
  return useMutation(patchSettingsOptions(useQueryClient()))
}
