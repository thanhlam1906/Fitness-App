import type { Review } from "@/features/review/types"
import type { Message } from "@/features/assistant/types"
import { resultView } from "@/features/assistant/utils/resultView"

export type VideoTarget = { exerciseId: string; parentRequestId?: string }

const FORM_CARDS = ["FORM_CHECK_START", "FORM_CHECK_RESULT", "EXERCISE_PICK"]

/**
 * Video gửi ở ô nhập chấm cho bài nào (design-nhan-bai-video-v1 §4): bài của thẻ chấm form gần nhất trong cuộc trò
 * chuyện. Kết quả gần nhất còn thiếu góc hay có video lỗi thì gộp với lần đó. null = chưa biết bài, máy chỉ nhận bài.
 * Chữ gõ kèm không đổi bài: không gọi LLM đoán bài. Dùng chung web và mobile.
 */
export function videoTarget(messages: Message[], pending: Review[]): VideoTarget | null {
  // Lần chấm đang chạy chưa xong nên chưa gộp được: chấm thành lần mới cùng bài, nếu nó mới hơn thẻ chấm form gần nhất
  // (đang chấm squat mà người tập vừa chọn Push-up thì theo Push-up).
  const running = [...pending].reverse().find((r) => r.kind !== "DETECT" && r.exerciseId)
  const lastCard = [...messages].reverse().find((m) => m.card && FORM_CARDS.includes(m.card.kind))
  if (running?.exerciseId && (!lastCard || Date.parse(running.createdAt) > Date.parse(lastCard.createdAt))) {
    return { exerciseId: running.exerciseId }
  }
  for (const m of [...messages].reverse()) {
    const card = m.card
    if (!card) continue
    if (card.kind === "FORM_CHECK_START" && card.formCheck) return { exerciseId: card.formCheck.exerciseId }
    if (card.kind === "FORM_CHECK_RESULT" && card.review?.exerciseId) {
      const review = card.review
      return resultView(review).canSendMore
        ? { exerciseId: review.exerciseId!, parentRequestId: review.id }
        : { exerciseId: review.exerciseId! }
    }
    // Thẻ chọn bài chưa bấm: chưa biết bài nào, để máy nhận bài.
    if (card.kind === "EXERCISE_PICK") return null
  }
  return null
}
