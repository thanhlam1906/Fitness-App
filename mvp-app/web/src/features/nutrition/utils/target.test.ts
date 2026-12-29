import { expect, it } from "vitest"
import { carbOf } from "./target"

it("tinh bột là phần calo còn lại sau đạm và béo, làm tròn như máy chủ", () => {
  expect(carbOf(2200, 150, 60)).toBe(265)
  // 265,25 làm tròn xuống
  expect(carbOf(2201, 150, 60)).toBe(265)
  // 265,5 làm tròn lên, như HALF_UP của máy chủ
  expect(carbOf(2202, 150, 60)).toBe(266)
})

it("đạm và béo vượt số calo thì tinh bột âm", () => {
  expect(carbOf(1500, 300, 100)).toBeLessThan(0)
})
