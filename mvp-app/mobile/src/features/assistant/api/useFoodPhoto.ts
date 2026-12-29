import { type MutationOptions, type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query"
import type { AskResponse, Card } from "@/features/assistant/types"
import type { Meal } from "@/features/nutrition/types"
import { api } from "~/api/client"
import { appendAnswer, threadKey, threadQuery } from "~/features/assistant/api/useThreads"
import type { Clip } from "~/features/assistant/api/useSubmitClips"
import { getCurrentThread } from "~/features/assistant/utils/currentThread"

export type SendPhoto = { threadId: string; note: string; image: Clip }

const PHOTO_CARD: Card = { kind: "PHOTO", exercises: null, picks: null, formCheck: null, review: null }

/** Bản mobile của useFoodPhoto web: gửi ảnh món ăn ở ô nhập (design-thuc-don-v1 §8.1). */
export function useSendPhoto() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ threadId, note, image }: SendPhoto) => {
      const form = new FormData()
      // React Native nhận file dạng { uri, name, type } trong FormData, như clip video.
      form.append("image", image as unknown as Blob)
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

/** Bản mobile của useApplyMealPlan web: "Đồng ý, thêm vào thực đơn" trên thẻ thực đơn (design-dinh-duong-v1 §7.3). */
export const applyMealPlanOptions = (queryClient: QueryClient, threadId: string) =>
  ({
    mutationFn: (messageId: string) => api.post<Card>(`/assistant/messages/${messageId}/meal-plan`, undefined),
    onSuccess: (card: Card, messageId: string) => {
      queryClient.setQueryData(
        threadQuery(threadId).queryKey,
        (t) => t && { ...t, messages: t.messages.map((m) => (m.id === messageId ? { ...m, card } : m)) },
      )
    },
    // Cả khi lỗi: thẻ có thể đã thành "Đã có đề xuất mới" hay đã thêm ở máy khác, tải lại để thẻ hiện đúng.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: threadKey(threadId) })
      void queryClient.invalidateQueries({ queryKey: ["meals"] })
    },
  }) satisfies MutationOptions<Card, Error, string>

export function useApplyMealPlan(threadId: string) {
  const queryClient = useQueryClient()
  return useMutation(applyMealPlanOptions(queryClient, threadId))
}
