import { BODY_PATHS } from "@/lib/bodyPaths"
import { pathBox } from "./pathBox"

it("đường thẳng tương đối, h, v, z", () => {
  expect(pathBox("M10 20l5 5h-3v4z")).toEqual({ x: 10, y: 20, w: 5, h: 9 })
})

it("đường cong lấy cả điểm điều khiển", () => {
  expect(pathBox("M0 0c10 0 10 10 0 10")).toEqual({ x: 0, y: 0, w: 10, h: 10 })
})

it("cung có cờ viết liền với số sau nó", () => {
  const b = pathBox("M311.02 531.71a.23.23 0 01-.19-.21")
  expect(b.x).toBeCloseTo(310.83)
  expect(b.y).toBeCloseTo(531.5)
})

it("đọc được mọi mảng của hình người, khung nằm trong khung vẽ", () => {
  for (const view of ["front", "back"] as const) {
    const [vx, vy, vw, vh] = BODY_PATHS[view].vb.split(" ").map(Number)
    for (const ds of Object.values(BODY_PATHS[view].p)) {
      for (const d of ds) {
        const b = pathBox(d)
        expect(b.w).toBeGreaterThan(0)
        expect(b.x).toBeGreaterThanOrEqual(vx - 5)
        expect(b.x + b.w).toBeLessThanOrEqual(vx + vw + 5)
        expect(b.y).toBeGreaterThanOrEqual(vy - 5)
        expect(b.y + b.h).toBeLessThanOrEqual(vy + vh + 5)
      }
    }
  }
})
