import { useQuery } from "@tanstack/react-query"
import type { Exercise, ExerciseRow } from "@/features/exercise/types"
import { api } from "~/api/client"

/**
 * Chỉ phần đọc danh sách bài của web/src/features/exercise/api/useExercises.ts (mobile không có trang quản trị).
 * guide=false: 1.328 bài kèm hướng dẫn là 1,1 MB, ô chọn bài không hiện chữ nào trong đó.
 *
 * Sắp theo tên một lần lúc nhận, ô tìm khỏi sắp lại ở mỗi phím gõ. Máy chủ bản mới đã sắp sẵn, nhưng APK còn gọi cả
 * máy chủ bản cũ. So chữ thường bằng `<`: localeCompare của Hermes chậm, 1.328 tên là thấy khựng.
 */
export function useExercises() {
  return useQuery({
    queryKey: ["exercises"],
    queryFn: async () => sortByName(await api.get<ExerciseRow[]>("/exercises?guide=false")),
    // Admin ít khi đổi danh sách: mở lại khung sửa buổi trong 5 phút thì khỏi tải lại.
    staleTime: 5 * 60_000,
  })
}

/** Một bài kèm hướng dẫn: màn chi tiết chương trình mở bài nào thì tải bài đó, danh sách gợi ý không kèm hướng dẫn. */
export function useExercise(id: string) {
  return useQuery({
    queryKey: ["exercises", id],
    queryFn: () => api.get<Exercise>(`/exercises/${id}`),
    enabled: !!id,
  })
}

export function sortByName<T extends { nameEn: string }>(rows: T[]): T[] {
  return rows
    .map((row) => ({ row, key: row.nameEn.toLowerCase() }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((x) => x.row)
}
