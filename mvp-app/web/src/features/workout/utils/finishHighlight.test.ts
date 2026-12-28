import { describe, expect, it } from "vitest"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import type { SetLogResponse } from "@/features/workout/types"
import { finishHighlight } from "./finishHighlight"

function ex(id: string, targetLoadKg: number | null, deltaKg: number | null): ScheduledExerciseView {
  return {
    id,
    exerciseId: id,
    exerciseSlug: id,
    exerciseName: `Bài ${id}`,
    muscleGroups: [],
    targetSets: 3,
    targetReps: 5,
    targetRepsMax: 5,
    targetLoadKg,
    loadDecision: deltaKg === null ? null : { id: `d-${id}`, direction: "UP", deltaKg, messageVi: "" },
  } as unknown as ScheduledExerciseView
}

function sets(exerciseId: string, loads: number[], skipped = false, reps = 5): SetLogResponse[] {
  return loads.map((loadKg, i) => ({
    id: `${exerciseId}-${i}`,
    exerciseId,
    setIndex: i,
    targetReps: 5,
    reps,
    loadKg,
    rpe: null,
    skipped,
  })) as SetLogResponse[]
}

describe("finishHighlight", () => {
  it("bài tăng tạ tập đủ set ở mức mới thì lên đầu; nhiều bài thì lấy bài tăng nhiều nhất", () => {
    const list = [ex("a", 62.5, 2.5), ex("b", 100, 5)]
    const h = finishHighlight([...sets("a", [62.5, 62.5, 62.5]), ...sets("b", [100, 100, 100])], list, 4000, "A", 3000)
    expect(h).toEqual({ title: "Bài b", kg: 100, up: "5 kg so với buổi trước", isVolume: false })
  })

  it("thiếu set ở mức tạ mới hoặc set bỏ qua thì không tính, quay về tổng tạ so với buổi cùng tên", () => {
    const list = [ex("a", 62.5, 2.5)]
    const logged = [...sets("a", [62.5, 60]), ...sets("a", [62.5], true)]
    expect(finishHighlight(logged, list, 3180, "B", 3000)).toEqual({
      title: "Tổng tạ buổi này",
      kg: 3180,
      up: "6% so với buổi B trước",
      isVolume: true,
    })
  })

  it("đủ set ở mức tạ mới nhưng hụt rep thì không coi là khoẻ lên", () => {
    const h = finishHighlight(sets("a", [62.5, 62.5, 62.5], false, 3), [ex("a", 62.5, 2.5)], 2812.5, "A", null)
    expect(h?.isVolume).toBe(true)
  })

  it("tổng tạ không tăng hoặc chưa có buổi trước thì không có câu so sánh; buổi toàn tự trọng thì không có số nổi bật", () => {
    expect(finishHighlight([], [], 2900, "A", 3000)?.up).toBeNull()
    expect(finishHighlight([], [], 2900, "A", null)?.up).toBeNull()
    expect(finishHighlight([], [ex("p", null, null)], 0, "C", null)).toBeNull()
  })
})
