import {
  type InfiniteData,
  type QueryClient,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import type { AskResponse, Card, Message, ThreadDetail, ThreadSummary } from "@/features/assistant/types"
import type { Review } from "@/features/review/types"
import { stillRunning } from "@/features/review/utils/reviewView"
import { api } from "~/api/client"
import { getCurrentThread, setCurrentThread } from "~/features/assistant/utils/currentThread"

// Bản mobile của web/src/features/assistant/api/useThreads.ts: cùng khoá cache, cùng đường gọi.
export const threadsKey = ["assistant", "threads"] as const
export const threadKey = (id: string) => ["assistant", "thread", id] as const

export const threadQuery = (id: string) =>
  queryOptions({
    queryKey: threadKey(id),
    queryFn: () => api.get<ThreadDetail>(`/assistant/threads/${id}`),
    // 404 (đã xoá ở máy khác) thì thử lại vô ích; màn tự quay về cuộc mới.
    retry: false,
  })

/**
 * Ghép câu vừa hỏi và câu trả lời vào cuộc đang giữ để hiện ngay, rồi tải lại cả cuộc ở nền lấy bản của server (id thật
 * của câu hỏi, giờ gửi). Đợi tải lại xong mới hiện là bắt người tập chờ thêm một lượt mạng sau khi đã có câu trả lời.
 */
export function appendAnswer(
  client: QueryClient,
  res: AskResponse,
  question: { text: string; card: Card | null },
  isNew: boolean,
) {
  const createdAt = new Date().toISOString()
  client.setQueryData(threadQuery(res.threadId).queryKey, (t): ThreadDetail | undefined => {
    // Cuộc cũ mà chưa tải được thì để nguyên: ghép vào chỗ trống là mất các tin trước đó tới khi tải xong.
    if (!t && !isNew) return undefined
    // Máy chủ lưu câu hỏi trước khi gọi AI: cuộc được tải lại trong lúc chờ (mở lại app) thì đã có câu này, có khi cả
    // câu trả lời. Ghép thêm là hiện hai lần. So cả loại thẻ: tin gửi video và tin gửi ảnh mà không gõ chữ thì chữ đều
    // rỗng, giống nhau.
    const old = t?.messages.filter((m) => m.id !== res.messageId) ?? []
    const last = old.at(-1)
    const saved = last?.role === "USER" && last.text === question.text && last.card?.kind === question.card?.kind
    return {
      id: res.threadId,
      title: t?.title ?? question.text,
      pendingReviews: t?.pendingReviews ?? [],
      messages: [
        ...old,
        ...(saved ? [] : [{ id: `hoi-${res.messageId}`, role: "USER" as const, sourceTitles: [], createdAt, ...question }]),
        {
          id: res.messageId,
          role: "ASSISTANT",
          text: res.answer,
          sourceTitles: res.sourceTitles,
          card: res.card,
          createdAt,
        },
      ],
    }
  })
  void client.invalidateQueries({ queryKey: threadKey(res.threadId) })
  void client.invalidateQueries({ queryKey: threadsKey })
}

// Khớp AssistantThreadService.PAGE_SIZE: trang đủ cỡ này thì có thể còn trang sau.
const THREAD_PAGE = 20

/** Máy chủ trả 20 cuộc mỗi trang, mới nhất trước; danh sách tải thêm trang khi người tập bấm "Xem cuộc cũ hơn". */
export function useThreads() {
  return useInfiniteQuery({
    queryKey: threadsKey,
    queryFn: ({ pageParam }) => api.get<ThreadSummary[]>(`/assistant/threads?page=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length === THREAD_PAGE ? all.length : undefined),
  })
}

export function useThread(id: string | null) {
  return useQuery({ ...threadQuery(id ?? ""), enabled: !!id })
}

/** Xoá hẳn trên máy chủ. Đang mở đúng cuộc đó thì về cuộc mới. */
export function useDeleteThread() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.del<void>(`/assistant/threads/${id}`),
    onSuccess: (_, id) => {
      if (getCurrentThread() === id) setCurrentThread(null)
      queryClient.removeQueries({ queryKey: threadKey(id) })
      queryClient.setQueryData<InfiniteData<ThreadSummary[]>>(
        threadsKey,
        (list) => list && { ...list, pages: list.pages.map((page) => page.filter((t) => t.id !== id)) },
      )
      void queryClient.invalidateQueries({ queryKey: threadsKey })
    },
  })
}

/** Bấm một bài ở thẻ chọn bài: máy chủ thêm thẻ chấm form của bài đó, không qua LLM. */
export function usePick(threadId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (exerciseId: string) => api.post<Message>(`/assistant/threads/${threadId}/pick`, { exerciseId }),
    onSuccess: (message) => {
      queryClient.setQueryData(
        threadQuery(threadId).queryKey,
        (t) => t && { ...t, messages: [...t.messages, message] },
      )
      void queryClient.invalidateQueries({ queryKey: threadKey(threadId) })
    },
  })
}

/** Lần chấm đang chờ: bắt đầu từ bản cuộc trò chuyện trả về, poll tới khi analyzer xong (hoặc quá 5 phút). */
export function useLiveReview(review: Review) {
  return useQuery({
    queryKey: ["review", review.id],
    queryFn: () => api.get<Review>(`/reviews/${review.id}`),
    initialData: review,
    // Mỗi giây, bằng nhịp analyzer nhận việc: hỏi thưa hơn là chấm xong rồi người tập vẫn ngồi chờ lượt hỏi sau.
    refetchInterval: (query) => (query.state.data && stillRunning(query.state.data) ? 1000 : false),
  })
}

/**
 * Nhờ máy chủ tạo tin nhận xét khi lần chấm xong, thay nó vào chỗ thẻ đang chấm, rồi tải lại cả cuộc ở nền. Là query
 * theo id lần chấm, staleTime vô hạn: màn dựng lại bao nhiêu lần cũng chỉ gọi một lần; hai máy cùng gọi thì máy chủ
 * vẫn trả đúng một tin (unique index V23). Tách riêng options để test được không cần dựng màn.
 */
export function reviewCommentOptions(queryClient: QueryClient, threadId: string, requestId: string) {
  return {
    queryKey: ["assistant", "comment", requestId],
    queryFn: async () => {
      const message = await api.post<Message>(`/assistant/threads/${threadId}/reviews/${requestId}/comment`, {})
      queryClient.setQueryData(
        threadQuery(threadId).queryKey,
        (t) =>
          t && {
            ...t,
            messages: [...t.messages.filter((m) => m.id !== message.id), message],
            pendingReviews: t.pendingReviews.filter((r) => r.id !== requestId),
          },
      )
      void queryClient.invalidateQueries({ queryKey: threadKey(threadId) })
      return message
    },
    staleTime: Infinity,
    retry: false,
  } as const
}

export function useReviewComment(threadId: string, requestId: string, finished: boolean) {
  const queryClient = useQueryClient()
  return useQuery({ ...reviewCommentOptions(queryClient, threadId, requestId), enabled: finished })
}
