import { describe, expect, it } from "vitest"
import { heatLevels, primaryLabels, primarySets, sessionLevels, setsPerPart, topLabels } from "@/lib/muscleMap"

const squat = { muscleGroups: ["QUADS", "GLUTES", "CORE"] }
const press = { muscleGroups: ["SHOULDERS", "TRICEPS", "CORE"] }
const row = { muscleGroups: ["LATS", "UPPER_BACK", "BICEPS"] }

describe("muscleMap", () => {
  it("cơ chính lấy mức 2 kể cả khi bài khác ghi nó là cơ phụ", () => {
    const levels = sessionLevels([squat, press, row])
    expect(levels).toMatchObject({ quadriceps: 2, deltoids: 2, "upper-back": 2, gluteal: 1, abs: 1, trapezius: 1 })
  })

  it("nhãn buổi là cơ chính mỗi bài, không trùng, bỏ mã không có trên hình", () => {
    expect(primaryLabels([squat, press, row, squat, { muscleGroups: ["CARDIO"] }, { muscleGroups: [] }])).toEqual([
      { part: "quadriceps", text: "Đùi trước" },
      { part: "deltoids", text: "Vai" },
      { part: "upper-back", text: "Lưng xô" },
    ])
  })

  it("một bài không cộng hai lần vào cùng một mảng", () => {
    expect(setsPerPart([{ ...row, sets: 3 }])["upper-back"]).toBe(3)
    expect(setsPerPart([{ ...squat, sets: 3 }, { ...squat, sets: 2 }]).quadriceps).toBe(5)
  })

  it("set của chương trình chỉ cộng vào cơ chính của bài", () => {
    expect(primarySets([{ ...squat, sets: 4 }, { ...row, sets: 4 }, { ...squat, sets: 3 }])).toEqual({
      quadriceps: 7,
      "upper-back": 4,
    })
  })

  it("bậc đậm theo số set: dưới 6, 6–8, từ 9", () => {
    expect(heatLevels({ a: 3, b: 6, c: 9 })).toEqual({ a: 1, b: 2, c: 3 })
  })

  it("nhãn ngày nghỉ lấy ba mảng nhiều set nhất, bụng và bụng chéo chỉ một lần", () => {
    const sets = { abs: 12, obliques: 12, gluteal: 12, deltoids: 9, chest: 6 }
    expect(topLabels(sets).map((l) => `${l.text} ${l.sub}`)).toEqual(["Bụng 12 set", "Mông 12 set", "Vai 9 set"])
  })
})
