// Bản mobile của web/src/features/nutrition/api/useMeals.ts: cùng khoá query, cùng endpoint, cùng cách đổi ngay trên
// màn. Tuỳ chọn của mutation tách khỏi hook để test được không cần dựng màn.
import {
  mutationOptions,
  type QueryClient,
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { addTotals } from "@/lib/food"
import type { Food, Meal, MealAddItem, MealDay, MealEntry, Totals } from "@/features/nutrition/types"
import type { HistoryRange, MealHistory } from "@/features/nutrition/utils/history"
import { api } from "~/api/client"

const dayKey = (date: string) => ["meals", date] as const
const HISTORY_KEY = ["meals", "history"] as const

/** Calo đã ăn từng ngày cho biểu đồ, tính đến hôm nay. */
export function useMealHistory(days: HistoryRange) {
  return useQuery({
    queryKey: [...HISTORY_KEY, days],
    queryFn: () => api.get<MealHistory>(`/meals/history?days=${days}`),
  })
}

export const mealDayQuery = (date: string) =>
  queryOptions({ queryKey: dayKey(date), queryFn: () => api.get<MealDay>(`/meals?date=${date}`) })

export function useMealDay(date: string) {
  return useQuery(mealDayQuery(date))
}

/**
 * Cả tuần để vẽ chấm "ngày có món" ở dải ngày. Mỗi ngày một query trùng khoá với useMealDay: bấm sang ngày khác là có
 * sẵn dữ liệu.
 * ponytail: 7 lần gọi /meals; chậm thì thêm API trả các ngày có món trong khoảng.
 */
export function useWeekMeals(days: string[]) {
  return useQueries({ queries: days.map(mealDayQuery) })
}

/** Danh sách món đang bật, vài trăm dòng, đổi ít: giữ 5 phút. */
export const foodsQuery = queryOptions({
  queryKey: ["foods"],
  queryFn: () => api.get<Food[]>("/foods"),
  staleTime: 5 * 60_000,
})

export function useFoods() {
  return useQuery(foodsQuery)
}

const ZERO: Totals = { kcal: 0, proteinG: 0, carbG: 0, fatG: 0 }

/**
 * Sửa bản đang hiện của một ngày rồi cộng lại hai tổng, để người tập thấy ngay thay vì chờ tải lại cả ngày. Cộng như
 * NutrientSum của backend; bản server tải ở nền ngay sau đó (refetchDay) là số cuối cùng.
 */
function editDay(client: QueryClient, date: string, edit: (entries: MealEntry[]) => MealEntry[]) {
  client.setQueryData(mealDayQuery(date).queryKey, (day) => {
    if (!day) return day
    const entries = edit(day.entries)
    return { ...day, entries, planned: addTotals(ZERO, entries), eaten: addTotals(ZERO, entries.filter((e) => e.eaten)) }
  })
}

/**
 * Mọi mutation làm đổi số của ngày đó đều tải lại ngày (decisions 10-19, không dựa vào mở lại màn). Chỉ lượt cuối cùng
 * đang chạy mới tải: tích liền mấy món thì bản tải giữa chừng chưa có món bấm sau, dấu tích sẽ nháy tắt.
 */
function refetchDay(client: QueryClient, date: string) {
  if (client.isMutating({ mutationKey: dayKey(date) }) !== 1) return
  void client.invalidateQueries({ queryKey: dayKey(date) })
  // Tích, sửa, xoá món đổi biểu đồ mức ăn.
  void client.invalidateQueries({ queryKey: HISTORY_KEY })
}

/** Đổi trên màn ngay khi bấm rồi mới gửi; server từ chối thì trả lại như trước lúc bấm. */
function editDayOptions<V extends string | { id: string }>(
  client: QueryClient,
  date: string,
  send: (v: V) => Promise<unknown>,
  edit: (entries: MealEntry[], v: V) => MealEntry[],
) {
  return mutationOptions({
    mutationKey: dayKey(date),
    // Gửi lần lượt, màn vẫn đổi ngay: tích rồi bỏ tích liền tay mà hai lời gọi chạy song song thì máy chủ có thể nhận
    // ngược thứ tự, dấu tích bật trở lại.
    scope: { id: `meals-${date}` },
    mutationFn: send,
    onMutate: async (v: V) => {
      await client.cancelQueries({ queryKey: dayKey(date) })
      const before = client.getQueryData(mealDayQuery(date).queryKey)
      editDay(client, date, (entries) => edit(entries, v))
      return before
    },
    // Chỉ trả lại món của lời gọi hỏng. Trả lại cả ngày thì món vừa bấm sau đó, còn đang chờ gửi, cũng mất theo.
    onError: (_error, v, before) => {
      const id = typeof v === "string" ? v : v.id
      const old = before?.entries.find((e) => e.id === id)
      if (!old) return
      editDay(client, date, (entries) =>
        entries.some((e) => e.id === id) ? entries.map((e) => (e.id === id ? old : e)) : [...entries, old],
      )
    },
    onSettled: () => refetchDay(client, date),
  })
}

export const patchMealOptions = (client: QueryClient, date: string) =>
  editDayOptions(
    client,
    date,
    ({ id, ...patch }: { id: string; servings?: number; meal?: Meal; eaten?: boolean }) =>
      api.patch<MealEntry>(`/meals/${id}`, patch),
    (entries, patch) => entries.map((e) => (e.id === patch.id ? { ...e, ...patch } : e)),
  )

export function usePatchMeal(date: string) {
  return useMutation(patchMealOptions(useQueryClient(), date))
}

export function useDeleteMeal(date: string) {
  return useMutation(
    editDayOptions(
      useQueryClient(),
      date,
      (id: string) => api.del<void>(`/meals/${id}`),
      (entries, id) => entries.filter((e) => e.id !== id),
    ),
  )
}

/** Thêm món: server trả về đúng các dòng vừa tạo, ghép vào là đủ. */
function appendMealsOptions<V>(client: QueryClient, date: string, send: (v: V) => Promise<MealEntry[]>) {
  return mutationOptions({
    mutationKey: dayKey(date),
    mutationFn: send,
    onSuccess: (added) => editDay(client, date, (entries) => [...entries, ...added]),
    onSettled: () => refetchDay(client, date),
  })
}

export const addMealsOptions = (client: QueryClient, date: string) =>
  appendMealsOptions(client, date, (items: MealAddItem[]) => api.post<MealEntry[]>("/meals", { date, items }))

export function useAddMeals(date: string) {
  return useMutation(addMealsOptions(useQueryClient(), date))
}

export function useCopyDay(to: string) {
  return useMutation(
    appendMealsOptions(useQueryClient(), to, (from: string) => api.post<MealEntry[]>("/meals/copy", { from, to })),
  )
}
