import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { threadKey, threadsKey } from "@/features/assistant/api/useThreads"
import type { AskResponse, Card } from "@/features/assistant/types"
import type { Meal } from "@/features/nutrition/types"

export type SendPhoto = { threadId: string; note: string; image: File }

/**
 * Gửi ảnh món ăn ở ô nhập (design-thuc-don-v1 §8.1). Ảnh vài MB nên không cần tiến độ như video. Chữ gõ kèm và id cuộc
 * đi trong thân request: câu có dấu dài vượt giới hạn dòng request, URL còn lọt log truy cập.
 */
export function useSendPhoto() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ threadId, note, image }: SendPhoto) => {
      const form = new FormData()
      form.append("image", image)
      form.append("threadId", threadId)
      if (note) form.append("note", note)
      return api.postForm<AskResponse>("/assistant/photos", form)
    },
    // Tin "Đã gửi một ảnh" và thẻ trả lời nằm trong cuộc trò chuyện: tải lại. Ảnh là tin đầu thì cuộc mới vừa có tên.
    onSuccess: (_, v) => {
      void queryClient.invalidateQueries({ queryKey: threadKey(v.threadId) })
      void queryClient.invalidateQueries({ queryKey: threadsKey })
    },
  })
}

/** "Thêm vào thực đơn hôm nay" trên thẻ (món vào thực đơn chưa tích đã ăn): server lấy số từ DB, client chỉ gửi id món và khẩu phần. */
export function useLogMeal(threadId: string, date: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ messageId, meal, items }: { messageId: string; meal: Meal; items: { foodId: string; servings: number }[] }) =>
      api.post<Card>(`/assistant/messages/${messageId}/meal`, { meal, items }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: threadKey(threadId) })
      void queryClient.invalidateQueries({ queryKey: ["meals", date] })
    },
  })
}
