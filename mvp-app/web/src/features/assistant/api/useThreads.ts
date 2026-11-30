import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { getCurrentThread, setCurrentThread } from "@/features/assistant/utils/currentThread"
import { stillRunning } from "@/features/review/utils/reviewView"
import type { Review } from "@/features/review/types"
import type { Message, ThreadDetail, ThreadSummary } from "@/features/assistant/types"

export const threadsKey = ["assistant", "threads"] as const
export const threadKey = (id: string) => ["assistant", "thread", id] as const

export const fetchThread = (id: string) => api.get<ThreadDetail>(`/assistant/threads/${id}`)

export function useThreads() {
  return useQuery({ queryKey: threadsKey, queryFn: () => api.get<ThreadSummary[]>("/assistant/threads") })
}

export function useThread(id: string | null) {
  return useQuery({
    queryKey: threadKey(id ?? ""),
    queryFn: () => fetchThread(id!),
    enabled: !!id,
    // 404 (đã xoá ở tab khác) thì thử lại vô ích; màn tự quay về cuộc mới.
    retry: false,
  })
}

/** Xoá hẳn trên máy chủ. Đang mở đúng cuộc đó thì về cuộc mới. */
export function useDeleteThread() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.del<void>(`/assistant/threads/${id}`),
    onSuccess: (_, id) => {
      if (getCurrentThread() === id) setCurrentThread(null)
      queryClient.removeQueries({ queryKey: threadKey(id) })
      return queryClient.invalidateQueries({ queryKey: threadsKey })
    },
  })
}

/** Bấm một bài ở thẻ chọn bài: máy chủ thêm thẻ chấm form của bài đó, không qua LLM. */
export function usePick(threadId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (exerciseId: string) => api.post<Message>(`/assistant/threads/${threadId}/pick`, { exerciseId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: threadKey(threadId) }),
  })
}

/** Lần chấm đang chờ: bắt đầu từ bản cuộc trò chuyện trả về, poll tới khi analyzer xong (hoặc quá 5 phút). */
export function useLiveReview(review: Review) {
  return useQuery({
    queryKey: ["review", review.id],
    queryFn: () => api.get<Review>(`/reviews/${review.id}`),
    initialData: review,
    refetchInterval: (query) => (query.state.data && stillRunning(query.state.data) ? 3000 : false),
  })
}

/**
 * Nhờ máy chủ tạo tin nhận xét khi lần chấm xong, rồi tải lại cuộc trò chuyện. useQuery theo id lần chấm nên dựng
 * lại bao nhiêu lần cũng chỉ gọi một lần; hai tab cùng gọi thì máy chủ vẫn trả đúng một tin (unique index V23).
 */
export function useReviewComment(threadId: string, requestId: string, finished: boolean) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: ["assistant", "comment", requestId],
    queryFn: async () => {
      const message = await api.post<Message>(`/assistant/threads/${threadId}/reviews/${requestId}/comment`, {})
      await queryClient.invalidateQueries({ queryKey: threadKey(threadId) })
      return message
    },
    enabled: finished,
    staleTime: Infinity,
    retry: false,
  })
}
