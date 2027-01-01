import { describe, expect, it } from "vitest"
import { eatenChart } from "./history"

const day = (date: string, eatenKcal: number | null) => ({ date, eatenKcal })
const box = { width: 340, height: 170, left: 36, right: 8, top: 12, bottom: 24 }

describe("eatenChart", () => {
  it("chưa tích ngày nào thì không có biểu đồ", () => {
    expect(eatenChart([day("2026-12-31", null), day("2027-01-01", null)], 3010, box)).toBeNull()
  })

  it("ngày chưa tích làm đứt đường, không vẽ thành 0", () => {
    const c = eatenChart(
      [day("2026-12-29", 2000), day("2026-12-30", 2500), day("2026-12-31", null), day("2027-01-01", 3000)],
      3000,
      box,
    )!
    expect(c.points.map((p) => p.kcal)).toEqual([2000, 2500, 3000])
    expect(c.path.match(/M/g)).toHaveLength(2)
    // Trục dọc theo mốc chẵn quanh số đang có, không bắt đầu từ 0.
    expect(c.ticks.map((t) => t.kcal)).toEqual([2000, 2500, 3000])
    expect(c.points[0]).toMatchObject({ x: 36, y: 146, date: "2026-12-29" })
    expect(c.points[2]).toMatchObject({ x: 332, y: 12 })
    expect(c.targetY).toBe(12)
  })

  it("không có mức ăn thì không có đường mức; một điểm duy nhất vẫn vẽ được", () => {
    const c = eatenChart([day("2027-01-01", 2000)], null, box)!
    expect(c.targetY).toBeNull()
    expect(c.points).toHaveLength(1)
    expect(c.points[0].x).toBe(184)
    expect(c.ticks.map((t) => t.kcal)).toEqual([1500, 2000, 2500])
  })

  it("khoảng rộng thì mốc thưa ra, tối đa 5 đường lưới", () => {
    const c = eatenChart([day("2026-12-31", 300), day("2027-01-01", 5200)], 3010, box)!
    expect(c.ticks.length).toBeLessThanOrEqual(5)
    expect(c.ticks[0].kcal).toBeLessThanOrEqual(300)
    expect(c.ticks.at(-1)!.kcal).toBeGreaterThanOrEqual(5200)
  })
})
