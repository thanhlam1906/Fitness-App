import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { Review } from "@/features/review/types"
import { api } from "~/api/client"
import { threadKey } from "~/features/assistant/api/useThreads"

/** Một clip đã quay hoặc chọn từ thư viện ảnh của máy. */
export type Clip = { uri: string; name: string; type: string }

export type SubmitClips = { exerciseId: string; threadId: string; parentRequestId?: string; clips: Clip[] }

/**
 * Bản mobile của useSubmitClips web. Đồng ý gửi nằm ngay cạnh nút gửi, backend từ chối nếu thiếu optIn. Trả tiến độ
 * (0–1) và `cancel` cho nút Huỷ; api.uploadForm tự dừng sau 120 s. Không gửi góc quay: analyzer tự nhận.
 */
export function useSubmitClips() {
  const queryClient = useQueryClient()
  const [progress, setProgress] = useState(0)
  const abort = useRef<AbortController | null>(null)
  const mutation = useMutation({
    mutationFn: ({ exerciseId, threadId, parentRequestId, clips }: SubmitClips) => {
      const form = new FormData()
      // FormData của React Native nhận { uri, name, type } thay cho File: nó tự đọc file từ uri khi gửi.
      clips.forEach((clip) => form.append("clips", clip as unknown as Blob))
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
