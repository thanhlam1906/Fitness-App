// Bản mobile của web/src/features/nutrition/api/useMeals.ts: cùng khoá query, cùng endpoint.
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "~/api/client"
import type { Food, Meal, MealAddItem, MealDay, MealEntry } from "@/features/nutrition/types"

const dayKey = (date: string) => ["meals", date] as const

export function useMealDay(date: string) {
  return useQuery({ queryKey: dayKey(date), queryFn: () => api.get<MealDay>(`/meals?date=${date}`) })
}

/**
 * Cả tuần để vẽ chấm "ngày có món" ở dải ngày. Mỗi ngày một query trùng khoá với useMealDay: bấm sang ngày khác là có
 * sẵn dữ liệu.
 * ponytail: 7 lần gọi /meals; chậm thì thêm API trả các ngày có món trong khoảng.
 */
export function useWeekMeals(days: string[]) {
  return useQueries({
    queries: days.map((date) => ({ queryKey: dayKey(date), queryFn: () => api.get<MealDay>(`/meals?date=${date}`) })),
  })
}

/** Danh sách món đang bật, vài trăm dòng, đổi ít: giữ 5 phút. */
export function useFoods() {
  return useQuery({ queryKey: ["foods"], queryFn: () => api.get<Food[]>("/foods"), staleTime: 5 * 60_000 })
}

/** Mọi mutation làm đổi số của ngày đó: tải lại ngày (decisions 10-19, không dựa vào mở lại màn). */
function useInvalidateDay() {
  const client = useQueryClient()
  return (date: string) => client.invalidateQueries({ queryKey: dayKey(date) })
}

export function useAddMeals(date: string) {
  const invalidate = useInvalidateDay()
  return useMutation({
    mutationFn: (items: MealAddItem[]) => api.post<MealEntry[]>("/meals", { date, items }),
    onSuccess: () => invalidate(date),
  })
}

export function usePatchMeal(date: string) {
  const invalidate = useInvalidateDay()
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; servings?: number; meal?: Meal; eaten?: boolean }) =>
      api.patch<MealEntry>(`/meals/${id}`, patch),
    onSuccess: () => invalidate(date),
  })
}

export function useDeleteMeal(date: string) {
  const invalidate = useInvalidateDay()
  return useMutation({
    mutationFn: (id: string) => api.del<void>(`/meals/${id}`),
    onSuccess: () => invalidate(date),
  })
}

export function useCopyDay(to: string) {
  const invalidate = useInvalidateDay()
  return useMutation({
    mutationFn: (from: string) => api.post<MealEntry[]>("/meals/copy", { from, to }),
    onSuccess: () => invalidate(to),
  })
}
