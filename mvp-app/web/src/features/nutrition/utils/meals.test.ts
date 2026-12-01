import { describe, expect, it } from "vitest"
import type { NutritionTarget } from "@/features/nutrition/types"
import { basisLine } from "./meals"

describe("basisLine", () => {
  it("nêu đủ đầu vào đã dùng", () => {
    const target = {
      kcal: 2810,
      basis: { weightKg: 70, heightCm: 175, age: 30, sessionsPerWeek: 4, goal: "MUSCLE" },
    } as NutritionTarget
    expect(basisLine(target)).toBe("Mức nên ăn tính từ 70 kg, 175 cm, 30 tuổi, 4 buổi/tuần, Tăng cơ.")
  })
})
