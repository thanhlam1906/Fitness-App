import { formatKg } from "@/lib/format"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import type { SetLogResponse } from "@/features/workout/types"

export type Highlight = {
  title: string
  kg: number
  /** Câu tăng so với lần trước, null khi không tăng hoặc không có lần trước để so. */
  up: string | null
  /** Số nổi bật là tổng tạ thì bỏ ô tổng tạ ở dưới cho khỏi nhắc lại. */
  isVolume: boolean
}

/**
 * Số nổi bật ở khối đầu màn xong buổi (doc/mockup-giao-dien-moi, duyệt 12-28). Ưu tiên bài vừa được tăng
 * tạ mà tập đủ số set ở mức tạ mới: đó là lúc người tập thấy mình khoẻ lên. Không có thì là tổng tạ buổi,
 * so với lần gần nhất tập buổi cùng tên. Mọi số đều do code tính từ set đã ghi và quyết định tải đã lưu.
 */
export function finishHighlight(
  sets: SetLogResponse[],
  exercises: ScheduledExerciseView[],
  volumeKg: number,
  label: string | null,
  previousVolumeKg: number | null,
): Highlight | null {
  const raised = exercises
    .filter((ex) => {
      const d = ex.loadDecision
      if (d?.direction !== "UP" || !d.deltaKg || ex.targetLoadKg === null) return false
      // Đủ cả tạ lẫn rep: hụt rep ở mức mới thì chưa phải "khoẻ lên", dù tạ đã tăng.
      const atTarget = sets.filter(
        (s) =>
          s.exerciseId === ex.exerciseId &&
          !s.skipped &&
          (s.loadKg ?? 0) >= ex.targetLoadKg! &&
          (s.reps ?? 0) >= ex.targetReps,
      )
      return atTarget.length >= ex.targetSets
    })
    .sort((a, b) => b.loadDecision!.deltaKg! - a.loadDecision!.deltaKg!)[0]
  if (raised) {
    return {
      title: raised.exerciseName,
      kg: raised.targetLoadKg!,
      up: `${formatKg(raised.loadDecision!.deltaKg)} so với buổi trước`,
      isVolume: false,
    }
  }
  // Buổi toàn bài tự trọng: "0 kg" to giữa màn chỉ làm người ta thấy như chưa tập gì.
  if (volumeKg === 0) return null
  const pct = previousVolumeKg ? Math.round(((volumeKg - previousVolumeKg) / previousVolumeKg) * 100) : 0
  return {
    title: "Tổng tạ buổi này",
    kg: volumeKg,
    up: pct >= 1 ? `${pct}% so với buổi ${label ?? ""} trước` : null,
    isVolume: true,
  }
}
