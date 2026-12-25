import type { Review } from "@/features/review/types"
import type { ViewCode } from "@/lib/formMeasures"
import type { Meal, NutritionTarget, Nutrients, Totals } from "@/features/nutrition/types"

/** Thẻ bài trả kèm câu trả lời (ExerciseCardResponse ở backend): nội dung đọc thẳng từ DB, trợ lý không tự viết. */
export type ExerciseCard = {
  slug: string
  nameEn: string
  /** Phần tử đầu là cơ chính. */
  muscleGroups: string[]
  equipment: string[]
  stepsVi: string[]
  mistakesVi: string[]
  imageVersion?: string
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

/** Một món trên thẻ "Nếu ăn thêm": số là của MỘT khẩu phần, code nhân với khẩu phần. */
export type MealImpactItem = Nutrients & { foodId: string; nameVi: string; portionLabel: string; servings: number }

/**
 * Thẻ "Nếu ăn thêm" (MealImpactResponse, design-thuc-don-v1 §8.2): ảnh chụp số lúc hỏi. before = Dự kiến cả ngày lúc
 * đó; loggedMeal khác null khi đã bấm "Thêm vào thực đơn hôm nay"; unknownNames = món AI thấy mà danh sách không có; loggedItems =
 * món thực sự đã ghi (người tập có thể đã đổi món trên thẻ).
 */
export type MealImpact = {
  date: string
  items: MealImpactItem[]
  before: Totals
  after: Totals
  target: NutritionTarget | null
  loggedMeal: Meal | null
  unknownNames: string[]
  loggedItems?: MealImpactItem[] | null
}

/**
 * Khớp CardResponse (backend): kind quyết trường nào có giá trị. GONE = bài hay lần chấm của thẻ không còn. VIDEOS =
 * tin của người tập gửi kèm video ở ô nhập, chỉ có số video. PHOTO = tin gửi ảnh món ăn (không lưu ảnh).
 * MEAL_IMPACT = thẻ "Nếu ăn thêm".
 */
export type Card = {
  kind:
    | "EXERCISE_GUIDE"
    | "EXERCISE_PICK"
    | "FORM_CHECK_START"
    | "FORM_CHECK_RESULT"
    | "GONE"
    | "VIDEOS"
    | "PHOTO"
    | "MEAL_IMPACT"
  exercises: ExerciseCard[] | null
  picks: ExercisePick[] | null
  formCheck: FormCheckStart | null
  review: Review | null
  videoCount?: number | null
  mealImpact?: MealImpact | null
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
