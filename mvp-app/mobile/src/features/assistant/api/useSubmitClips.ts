import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { Review } from "@/features/review/types"
import { api } from "~/api/client"
import { threadKey, threadsKey } from "~/features/assistant/api/useThreads"

/** Một clip đã quay hoặc chọn từ thư viện ảnh của máy. */
export type Clip = { uri: string; name: string; type: string }

/** Không có exerciseId = chưa biết bài, máy chỉ nhận bài từ video (design-nhan-bai-video-v1 §4). */
export type SubmitClips = { exerciseId?: string; threadId: string; parentRequestId?: string; note: string; clips: Clip[] }

/**
 * Bản mobile của useSubmitClips web. Bấm gửi là đồng ý nên luôn kèm optIn (backend vẫn từ chối nếu thiếu). Trả tiến độ
 * (0–1) và `cancel` cho nút Huỷ; api.uploadForm tự dừng sau 120 s. Không gửi góc quay: analyzer tự nhận.
 */
export function useSubmitClips() {
  const queryClient = useQueryClient()
  const [progress, setProgress] = useState(0)
  const abort = useRef<AbortController | null>(null)
  const mutation = useMutation({
    mutationFn: ({ exerciseId, threadId, parentRequestId, note, clips }: SubmitClips) => {
      const form = new FormData()
      // FormData của React Native nhận { uri, name, type } thay cho File: nó tự đọc file từ uri khi gửi.
      clips.forEach((clip) => form.append("clips", clip as unknown as Blob))
      // Trong thân request, không trên URL: câu dài có dấu vượt giới hạn dòng request, URL còn lọt log truy cập.
      if (note) form.append("note", note)
      const query = new URLSearchParams({ optIn: "true", threadId })
      if (exerciseId) query.set("exerciseId", exerciseId)
      if (parentRequestId) query.set("parentRequestId", parentRequestId)
      abort.current = new AbortController()
      setProgress(0)
      return api.uploadForm<Review>(`/reviews?${query}`, form, { onProgress: setProgress, signal: abort.current.signal })
    },
    // Tin "N video" và thẻ đang xử lý nằm trong cuộc trò chuyện: tải lại. Video là tin đầu thì cuộc mới vừa có tên.
    onSuccess: (_, v) => {
      void queryClient.invalidateQueries({ queryKey: threadKey(v.threadId) })
      void queryClient.invalidateQueries({ queryKey: threadsKey })
    },
  })
  return { ...mutation, progress, cancel: () => abort.current?.abort() }
}
