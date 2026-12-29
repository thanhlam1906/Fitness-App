import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "@/api/client";
import type { NutritionSettings } from "@/features/nutrition/types";

const settingsKey = ["nutrition-settings"] as const;

export const nutritionSettingsQuery = queryOptions({
  queryKey: settingsKey,
  queryFn: () => api.get<NutritionSettings>("/nutrition/settings"),
});

export function useNutritionSettings() {
  return useQuery(nutritionSettingsQuery);
}

/**
 * Máy chủ trả cài đặt sau khi sửa: ghi thẳng vào cache. Đổi mức ăn thì khung tổng mọi ngày tải lại; bữa ăn, không ăn,
 * dị ứng không có trong /meals nên khỏi tải lại cả tuần mỗi lần thêm một mục.
 */
function useSettingsMutation<V>(
  fn: (v: V) => Promise<NutritionSettings>,
  refreshMeals: boolean,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKey, settings);
      if (refreshMeals)
        void queryClient.invalidateQueries({ queryKey: ["meals"] });
    },
  });
}

export function useSaveTarget() {
  return useSettingsMutation(
    (t: { kcal: number; proteinG: number; fatG: number }) =>
      api.put<NutritionSettings>("/nutrition/settings/target", t),
    true,
  );
}

export function useClearTarget() {
  return useSettingsMutation(
    () => api.del<NutritionSettings>("/nutrition/settings/target"),
    true,
  );
}

export function usePatchNutritionSettings() {
  return useSettingsMutation(
    (p: Partial<Pick<NutritionSettings, "meals" | "avoid" | "allergies">>) =>
      api.patch<NutritionSettings>("/nutrition/settings", p),
    false,
  );
}
