import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { appendAnswer, threadKey, threadQuery } from "@/features/assistant/api/useThreads"
import { getCurrentThread } from "@/features/assistant/utils/currentThread"
import { shrinkPhoto } from "@/features/assistant/utils/shrinkPhoto"
import type { AskResponse, Card } from "@/features/assistant/types"
import type { Meal } from "@/features/nutrition/types"

export type SendPhoto = { threadId: string; note: string; image: File }

const PHOTO_CARD: Card = { kind: "PHOTO", exercises: null, picks: null, formCheck: null, review: null }

/**
 * Gửi ảnh món ăn ở ô nhập (design-thuc-don-v1 §8.1). Ảnh thu nhỏ trước khi gửi nên không cần tiến độ như video. Chữ gõ
 * kèm và id cuộc đi trong thân request: câu có dấu dài vượt giới hạn dòng request, URL còn lọt log truy cập.
 */
export function useSendPhoto() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ threadId, note, image }: SendPhoto) => {
      const form = new FormData()
      form.append("image", await shrinkPhoto(image), image.name)
      form.append("threadId", threadId)
      if (note) form.append("note", note)
      return api.postForm<AskResponse>("/assistant/photos", form)
    },
    // Ảnh là tin đầu thì cuộc mới này chưa có gì để tải: Composer chuyển sang nó ngay sau đây.
    onSuccess: (res, v) =>
      appendAnswer(queryClient, res, { text: v.note, card: PHOTO_CARD }, getCurrentThread() === null),
  })
}

/** "Thêm vào thực đơn hôm nay" trên thẻ (món vào thực đơn chưa tích đã ăn): server lấy số từ DB, client chỉ gửi id món và khẩu phần. */
export function useLogMeal(threadId: string, date: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ messageId, meal, items }: { messageId: string; meal: Meal; items: { foodId: string; servings: number }[] }) =>
      api.post<Card>(`/assistant/messages/${messageId}/meal`, { meal, items }),
    onSuccess: (card, { messageId }) => {
      // Server trả thẻ "Đã thêm vào bữa…": thay ngay, không để nút Thêm sáng lại trong lúc tải lại cuộc trò chuyện.
      queryClient.setQueryData(
        threadQuery(threadId).queryKey,
        (t) => t && { ...t, messages: t.messages.map((m) => (m.id === messageId ? { ...m, card } : m)) },
      )
    },
    // Cả khi lỗi: món đã được thêm ở tab hay máy khác thì server báo trùng, tải lại để thẻ hiện "Đã thêm vào bữa…".
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: threadKey(threadId) })
      void queryClient.invalidateQueries({ queryKey: ["meals", date] })
    },
  })
}

/**
 * "Đồng ý, thêm vào thực đơn" trên thẻ thực đơn: server đọc đề xuất đã lưu trong tin, client chỉ gửi id tin
 * (design-dinh-duong-v1 §7.3).
 */
export function useApplyMealPlan(threadId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (messageId: string) => api.post<Card>(`/assistant/messages/${messageId}/meal-plan`, undefined),
    onSuccess: (card, messageId) => {
      queryClient.setQueryData(
        threadQuery(threadId).queryKey,
        (t) => t && { ...t, messages: t.messages.map((m) => (m.id === messageId ? { ...m, card } : m)) },
      )
    },
    // Cả khi lỗi: thẻ có thể đã thành "Đã có đề xuất mới" hay đã thêm ở tab khác, tải lại để thẻ hiện đúng.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: threadKey(threadId) })
      void queryClient.invalidateQueries({ queryKey: ["meals"] })
    },
  })
}
