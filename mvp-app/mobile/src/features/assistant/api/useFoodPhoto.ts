import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { AskResponse, Card } from "@/features/assistant/types"
import type { Meal } from "@/features/nutrition/types"
import { api } from "~/api/client"
import { threadKey, threadsKey } from "~/features/assistant/api/useThreads"
import type { Clip } from "~/features/assistant/api/useSubmitClips"

export type SendPhoto = { threadId: string; note: string; image: Clip }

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
