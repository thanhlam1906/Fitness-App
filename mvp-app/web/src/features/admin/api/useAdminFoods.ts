import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import type { FoodFormValues } from "@/features/admin/types/foodSchema"
import type { Food } from "@/features/nutrition/types"

/** Cả món đã xoá (dòng mờ): admin cần thấy để bật lại hay sửa. */
export function useAdminFoods() {
  return useQuery({ queryKey: ["admin-foods"], queryFn: () => api.get<Food[]>("/admin/foods") })
}

/** Lưu xong thì tải lại danh sách admin và danh sách người tập chọn món. */
function useInvalidateFoods() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: ["admin-foods"] })
    client.invalidateQueries({ queryKey: ["foods"] })
  }
}

export function useSaveFood() {
  const invalidate = useInvalidateFoods()
  return useMutation({
    mutationFn: ({ id, values }: { id: string | null; values: FoodFormValues }) =>
      id ? api.put<Food>(`/admin/foods/${id}`, values) : api.post<Food>("/admin/foods", values),
    onSuccess: invalidate,
  })
}

export function useDeleteFood() {
  const invalidate = useInvalidateFoods()
  return useMutation({ mutationFn: (id: string) => api.del<Food>(`/admin/foods/${id}`), onSuccess: invalidate })
}
