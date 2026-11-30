import type { Review } from "@/features/review/types"
import type { ViewCode } from "@/lib/formMeasures"

/** Thẻ bài trả kèm câu trả lời (ExerciseCardResponse ở backend): nội dung đọc thẳng từ DB, trợ lý không tự viết. */
export type ExerciseCard = {
  slug: string
  nameEn: string
  /** Phần tử đầu là cơ chính. */
  muscleGroups: string[]
  equipment: string[]
  stepsVi: string[]
  mistakesVi: string[]
}

/** Một bài trong thẻ "bạn chọn bài muốn chấm": chỉ bài admin đã cài cách chấm. */
export type ExercisePick = { id: string; nameEn: string }

/** Thẻ chấm form của một bài: góc cần quay và hướng dẫn quay đều từ dữ liệu admin. */
export type FormCheckStart = {
  exerciseId: string
  nameEn: string
  neededViews: ViewCode[]
  /** jsonb thô admin nhập, đọc bằng parseFilmingGuide. */
  filmingGuide: string | null
}

/**
 * Khớp CardResponse (backend): kind quyết trường nào có giá trị. GONE = bài hay lần chấm của thẻ không còn. VIDEOS =
 * tin của người tập gửi kèm video ở ô nhập, chỉ có số video.
 */
export type Card = {
  kind: "EXERCISE_GUIDE" | "EXERCISE_PICK" | "FORM_CHECK_START" | "FORM_CHECK_RESULT" | "GONE" | "VIDEOS"
  exercises: ExerciseCard[] | null
  picks: ExercisePick[] | null
  formCheck: FormCheckStart | null
  review: Review | null
  videoCount?: number | null
}

// Khớp AssistantController.AskResponse (backend). Không SSE, trả một lần.
export type AskResponse = {
  /** Dòng câu trả lời đã lưu ở server — nút "cái này sai" gửi kèm id này. */
  messageId: string
  answer: string
  blocked: boolean
  threadId: string
  sourceTitles: string[]
  toolsCalled: string[]
  guardResult: "OK" | "NUMBERS_UNGROUNDED" | "BLOCKED_D"
  card: Card | null
}

/** Một tin khi mở lại cuộc trò chuyện (MessageResponse). card null = tin chỉ có chữ. */
export type Message = {
  id: string
  role: "USER" | "ASSISTANT"
  text: string
  sourceTitles: string[]
  card: Card | null
  createdAt: string
}

export type ThreadSummary = { id: string; title: string; updatedAt: string }

/** pendingReviews: lần chấm chưa có tin nhận xét, web hiện thẻ "đang chấm" và poll. */
export type ThreadDetail = { id: string; title: string; messages: Message[]; pendingReviews: Review[] }
