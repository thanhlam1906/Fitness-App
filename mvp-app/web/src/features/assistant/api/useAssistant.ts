import { useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { fetchThread, threadKey, threadsKey } from "@/features/assistant/api/useThreads"
import { getCurrentThread, setCurrentThread } from "@/features/assistant/utils/currentThread"
import type { AskResponse } from "@/features/assistant/types"

// Cùng key cho mọi lần dựng AssistantPage — react-query giữ trạng thái theo key này chứ không
// theo component, nên rời trang rồi quay lại lúc câu hỏi cũ chưa có trả lời vẫn thấy "đang chờ"
// đúng (code-reviewer 09-29 #2): đọc bằng useMutationState({ mutationKey: ASK_KEY }).
export const ASK_KEY = ["assistant", "ask"]

export type AskVariables = { question: string; threadId: string | null }

/**
 * Hỏi rồi tải lại cuộc trò chuyện từ máy chủ trước khi xong: bong bóng câu hỏi đang chờ biến mất đúng lúc tin
 * thật đã có, không chớp trống. Chạy trong mutationFn nên rời trang lúc chờ vẫn ghi đủ.
 */
export function useAssistant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ASK_KEY,
    mutationFn: async (body: AskVariables) => {
      const res = await api.post<AskResponse>("/assistant/messages", body)
      await queryClient.fetchQuery({ queryKey: threadKey(res.threadId), queryFn: () => fetchThread(res.threadId) })
      // Người tập đã mở cuộc khác lúc chờ thì không kéo họ về.
      if (getCurrentThread() === body.threadId) setCurrentThread(res.threadId)
      void queryClient.invalidateQueries({ queryKey: threadsKey })
      return res
    },
  })
}
