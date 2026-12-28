import { EQUIPMENT_OPTIONS } from "@/features/profile/types"
import type { CycleExerciseView, TemplateCandidate } from "@/features/program/api/useCandidates"

/** Dụng cụ chương trình cần; không cần gì thì ghi "Không dụng cụ". */
export function equipmentLabel(required: string[]): string {
  if (required.length === 0) return "Không dụng cụ"
  return EQUIPMENT_OPTIONS.filter((o) => required.includes(o.value))
    .map((o) => o.label)
    .join(", ")
}

/** "4 buổi/tuần", "2–3 buổi/tuần". */
export function sessionsLabel(t: Pick<TemplateCandidate, "sessionsMin" | "sessionsMax">): string {
  const n = t.sessionsMin === t.sessionsMax ? `${t.sessionsMin}` : `${t.sessionsMin}–${t.sessionsMax}`
  return `${n} buổi/tuần`
}

/** "nghỉ 2 phút 30", "nghỉ 1 phút", "nghỉ 45 giây". */
export function restLabel(sec: number): string {
  const min = Math.floor(sec / 60)
  const rest = sec % 60
  if (min === 0) return `nghỉ ${rest} giây`
  return rest === 0 ? `nghỉ ${min} phút` : `nghỉ ${min} phút ${rest}`
}

/** Mọi lượt bài trong chu kỳ: bài lặp ở hai buổi tính hai lượt, để cộng set cho đúng. */
export function cycleExercises(t: TemplateCandidate): CycleExerciseView[] {
  return t.days.flatMap((d) => d.exercises)
}

/** Bài tự tăng tạ và mức tăng mỗi lần, mỗi bài một dòng theo thứ tự xuất hiện. Rỗng thì màn bỏ mục tăng tạ. */
export function loadIncrements(t: TemplateCandidate): { slug: string; name: string; incrementKg: number }[] {
  const seen = new Map<string, { slug: string; name: string; incrementKg: number }>()
  for (const ex of cycleExercises(t)) {
    if (ex.incrementKg !== null && !seen.has(ex.slug)) {
      seen.set(ex.slug, { slug: ex.slug, name: ex.name, incrementKg: ex.incrementKg })
    }
  }
  return [...seen.values()]
}
