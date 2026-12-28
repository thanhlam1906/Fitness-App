import { formatKg } from "@/lib/format"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import { formatTarget } from "@/features/schedule/utils/programDays"

/** Mục tiêu một bài: "3×5" nhạt, mức tạ đậm, cách nhau bằng khoảng trống chứ không ghép bằng dấu chấm (12-28). */
export function Target({ ex }: { ex: Pick<ScheduledExerciseView, "targetSets" | "targetReps" | "targetRepsMax" | "targetLoadKg"> }) {
  return (
    <span className="num flex gap-3 whitespace-nowrap">
      <span className="text-[var(--color-text-muted)]">{formatTarget(ex)}</span>
      {ex.targetLoadKg !== null && <span className="font-semibold">{formatKg(ex.targetLoadKg)}</span>}
    </span>
  )
}
