import { GOALS } from "@/features/profile/types"
import type { NutritionTarget } from "@/features/nutrition/types"

/** Dòng "Tính từ…" dưới mức nên ăn: người tập thấy con số đến từ đâu, sai thì sửa Hồ sơ hoặc báo sai. */
export function basisLine(target: NutritionTarget): string {
  const b = target.basis
  const goal = GOALS.find((g) => g.value === b.goal)?.label
  const parts = [`${b.weightKg} kg`, `${b.heightCm} cm`, `${b.age} tuổi`]
  if (b.sessionsPerWeek > 0) parts.push(`${b.sessionsPerWeek} buổi/tuần`)
  if (goal) parts.push(goal)
  return `Mức nên ăn tính từ ${parts.join(", ")}.`
}
