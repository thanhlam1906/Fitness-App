import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import type { AdminFood, FoodFormValues } from "@/features/admin/types/foodSchema"

/** Cả món đã xoá (dòng mờ): admin cần thấy để bật lại hay sửa. */
export function useAdminFoods() {
  return useQuery({ queryKey: ["admin-foods"], queryFn: () => api.get<AdminFood[]>("/admin/foods") })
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
      id ? api.put<AdminFood>(`/admin/foods/${id}`, values) : api.post<AdminFood>("/admin/foods", values),
    onSuccess: invalidate,
  })
}

export function useDeleteFood() {
  const invalidate = useInvalidateFoods()
  return useMutation({ mutationFn: (id: string) => api.del<AdminFood>(`/admin/foods/${id}`), onSuccess: invalidate })
}
