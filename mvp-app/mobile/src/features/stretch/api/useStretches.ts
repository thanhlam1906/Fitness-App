import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { StretchDay } from "@/features/stretch/types"
import { api } from "~/api/client"

// Bản mobile của web/src/features/stretch/api/useStretches.ts.
const stretchDayKey = (date: string) => ["stretches", date] as const

export function useStretchDay(date: string) {
  return useQuery({
    queryKey: stretchDayKey(date),
    queryFn: () => api.get<StretchDay>(`/stretches?date=${date}`),
  })
}

export function useMarkStretchDone(date: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (slug: string) => api.post<void>("/stretches/done", { date, slug }),
    // Ghi lại cùng bài vẫn một tích, nên mạng chập chờn thì thử lại cho khỏi mất tích.
    retry: 3,
    // Server chỉ trả "đã lưu": tự đánh tích trong cache, dải tiến độ và màn Lịch đổi ngay, khỏi tải lại. Huỷ trước lượt
    // tải đang chạy: về Lịch lúc bài cuối đang lưu thì Lịch tải lại, máy chủ đọc bảng trước khi ghi, kết quả về sau
    // sẽ xoá mất tích (code-reviewer bắt 12-31).
    onSuccess: async (_, slug) => {
      await queryClient.cancelQueries({ queryKey: stretchDayKey(date) })
      queryClient.setQueryData<StretchDay>(
        stretchDayKey(date),
        (day) => day && { items: day.items.map((s) => (s.slug === slug ? { ...s, done: true } : s)) },
      )
    },
  })
}
