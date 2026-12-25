import { expect, it } from "vitest"
import { plainText } from "./plainText"

it("bỏ dấu in đậm và dấu tiêu đề, giữ nguyên chữ, gạch đầu dòng và phép nhân", () => {
  expect(plainText("## Tuần này\n- **Thứ 5, 24/12** (Đã tập):\n  - Squat: 3 * 5 rep")).toBe(
    "Tuần này\n- Thứ 5, 24/12 (Đã tập):\n  - Squat: 3 * 5 rep",
  )
})
