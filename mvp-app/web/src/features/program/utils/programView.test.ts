import { describe, expect, it } from "vitest"
import type { CycleExerciseView, TemplateCandidate } from "@/features/program/api/useCandidates"
import { loadIncrements, restLabel, sessionsLabel } from "./programView"

const ex = (slug: string, incrementKg: number | null): CycleExerciseView => ({
  slug,
  name: slug,
  sets: 3,
  repsMin: 5,
  repsMax: 5,
  restSec: 90,
  needsLoad: incrementKg !== null,
  muscleGroups: [],
  incrementKg,
  exerciseId: null,
  imageVersion: null,
})

describe("programView", () => {
  it("số buổi cố định ghi một số, có khoảng thì ghi khoảng", () => {
    expect(sessionsLabel({ sessionsMin: 4, sessionsMax: 4 })).toBe("4 buổi/tuần")
    expect(sessionsLabel({ sessionsMin: 2, sessionsMax: 3 })).toBe("2–3 buổi/tuần")
  })

  it("thời gian nghỉ ghi theo phút, lẻ thì thêm giây", () => {
    expect(restLabel(150)).toBe("nghỉ 2 phút 30")
    expect(restLabel(60)).toBe("nghỉ 1 phút")
    expect(restLabel(45)).toBe("nghỉ 45 giây")
  })

  it("mức tăng mỗi bài một dòng, bỏ bài không tự tăng tạ", () => {
    const template = {
      days: [
        { order: 1, label: "A", exercises: [ex("squat", 2.5), ex("push-up", null)] },
        { order: 2, label: "B", exercises: [ex("squat", 2.5), ex("press", 1.25)] },
      ],
    } as TemplateCandidate
    expect(loadIncrements(template).map((i) => `${i.slug} ${i.incrementKg}`)).toEqual(["squat 2.5", "press 1.25"])
  })
})
