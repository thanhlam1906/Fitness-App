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

/** Máy chủ trả cài đặt sau khi sửa: ghi thẳng vào cache. Khung tổng mọi ngày so với mức ăn nên tải lại. */
function settingsMutation<V>(client: QueryClient, fn: (v: V) => Promise<NutritionSettings>) {
  return mutationOptions({
    mutationFn: fn,
    onSuccess: (settings: NutritionSettings) => {
      client.setQueryData(settingsKey, settings)
      void client.invalidateQueries({ queryKey: ["meals"] })
    },
  })
}

export const saveTargetOptions = (client: QueryClient) =>
  settingsMutation(client, (t: { kcal: number; proteinG: number; fatG: number }) =>
    api.put<NutritionSettings>("/nutrition/settings/target", t),
  )

export const clearTargetOptions = (client: QueryClient) =>
  settingsMutation(client, () => api.del<NutritionSettings>("/nutrition/settings/target"))

export const patchSettingsOptions = (client: QueryClient) =>
  settingsMutation(client, (p: Partial<Pick<NutritionSettings, "meals" | "avoid" | "allergies">>) =>
    api.patch<NutritionSettings>("/nutrition/settings", p),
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
