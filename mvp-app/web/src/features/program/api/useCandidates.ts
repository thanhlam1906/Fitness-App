import { useQuery } from "@tanstack/react-query"
import { api } from "@/api/client"

export type CycleExerciseView = {
  slug: string
  name: string
  sets: number
  repsMin: number
  repsMax: number
  restSec: number
  needsLoad: boolean
  /** Nhóm đứng đầu là cơ chính. */
  muscleGroups: string[]
  /** Mức tăng mỗi lần của bộ quy tắc; null là bài không tự tăng tạ. */
  incrementKg: number | null
  /** null khi bài trong chương trình chưa có trong thư viện bài: không mở được hướng dẫn. */
  exerciseId: string | null
  imageVersion: string | null
}

export type CycleDayView = {
  order: number
  label: string
  exercises: CycleExerciseView[]
}

export type TemplateCandidate = {
  id: string
  slug: string
  name: string
  methodology: string | null
  sessionsMin: number
  sessionsMax: number
  requiredEquipment: string[]
  /** false = hợp thiết bị nhưng lệch số buổi/tuần đã khai; backend xếp sau nhóm đúng số buổi. */
  matchesSessions: boolean
  days: CycleDayView[]
  /** Ngưỡng giảm tạ của chương trình, để màn chi tiết nói đúng số bộ quy tắc dùng. */
  progression: { missedSetsToDeload: number; failStreakToDeload: number; deloadPct: number }
}

export function useCandidates() {
  return useQuery({
    queryKey: ["program-candidates"],
    queryFn: () => api.get<TemplateCandidate[]>("/programs/candidates"),
    retry: false, // 404 = chưa onboarding xong, thử lại cũng thế
  })
}

/**
 * Một chương trình trong danh sách gợi ý theo slug trên đường dẫn. Màn chi tiết và màn xếp lịch đọc chung bộ nhớ đệm
 * với màn danh sách nên không gọi máy chủ thêm lần nào.
 */
export function useCandidate(slug: string) {
  const candidates = useCandidates()
  return { isLoading: candidates.isLoading, template: candidates.data?.find((c) => c.slug === slug) ?? null }
}

/** Bài cần nhập mức tạ khởi điểm (A7) — lấy thẳng từ cấu trúc template, không bắt gõ slug. */
export function loadableExercises(template: TemplateCandidate): CycleExerciseView[] {
  const seen = new Map<string, CycleExerciseView>()
  for (const day of template.days) {
    for (const exercise of day.exercises) {
      if (exercise.needsLoad && !seen.has(exercise.slug)) {
        seen.set(exercise.slug, exercise)
      }
    }
  }
  return [...seen.values()]
}
