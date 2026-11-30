import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { threadKey } from "@/features/assistant/api/useThreads"
import type { Review } from "@/features/review/types"

export type SubmitClips = { exerciseId: string; threadId: string; parentRequestId?: string; files: File[] }

/**
 * Gửi video chấm form từ thẻ trong trợ lý. Đồng ý gửi nằm ngay cạnh nút chọn video, backend từ chối nếu thiếu optIn.
 * Video vài chục MB qua 4G mất cả phút: trả tiến độ (0–1) và `cancel` cho nút Huỷ; api.uploadForm tự dừng sau 120 s.
 * Không gửi góc quay: analyzer tự nhận góc từng video.
 */
export function useSubmitClips() {
  const queryClient = useQueryClient()
  const [progress, setProgress] = useState(0)
  const abort = useRef<AbortController | null>(null)
  const mutation = useMutation({
    mutationFn: ({ exerciseId, threadId, parentRequestId, files }: SubmitClips) => {
      const form = new FormData()
      files.forEach((file) => form.append("clips", file))
      const query = new URLSearchParams({ exerciseId, optIn: "true", threadId })
      if (parentRequestId) query.set("parentRequestId", parentRequestId)
      abort.current = new AbortController()
      setProgress(0)
      return api.uploadForm<Review>(`/reviews?${query}`, form, { onProgress: setProgress, signal: abort.current.signal })
    },
    // Lần chấm mới nằm trong pendingReviews của cuộc trò chuyện: tải lại để hiện thẻ đang chấm.
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: threadKey(v.threadId) }),
  })
  return { ...mutation, progress, cancel: () => abort.current?.abort() }
}
