import { expect, it } from "vitest"
import type { Stretch } from "@/features/stretch/types"
import { actionLabel, clockAt, formatClock, holdLabel, minutesLabel, startIndex } from "./stretch"

const s = (slug: string, perSide: boolean, done = false): Stretch => ({
  slug, name: slug, holdSeconds: 30, perSide, steps: [], imageVersion: null, done,
})
const routine = [s("a", true), s("b", true), s("c", true), s("d", false), s("e", true)]

it("tổng thời gian: bài hai bên tính gấp đôi, 270 giây là khoảng 5 phút", () => {
  expect(minutesLabel(routine)).toBe("5 bài, khoảng 5 phút")
  expect(minutesLabel([s("d", false)])).toBe("1 bài, khoảng 1 phút")
})

it("giây giữ: bài hai bên ghi mỗi bên", () => {
  expect(holdLabel(s("a", true))).toBe("30 giây mỗi bên")
  expect(holdLabel(s("d", false))).toBe("30 giây")
})

it("nút: chưa bài nào thì Bắt đầu, xong một phần thì Tiếp tục ở bài đầu chưa xong, xong hết thì Làm lại từ bài 1", () => {
  expect([actionLabel(routine), startIndex(routine)]).toEqual(["Bắt đầu", 0])
  const half = [s("a", true, true), s("b", true, true), s("c", true), s("d", false, true), s("e", true)]
  expect([actionLabel(half), startIndex(half)]).toEqual(["Tiếp tục", 2])
  const all = routine.map((r) => ({ ...r, done: true }))
  expect([actionLabel(all), startIndex(all)]).toEqual(["Làm lại", 0])
})

it("đồng hồ bài hai bên: hết bên trái thì sang bên phải, đếm lại từ đầu", () => {
  expect(clockAt(s("a", true), 0)).toEqual({ side: "left", left: 30 })
  expect(clockAt(s("a", true), 29)).toEqual({ side: "left", left: 1 })
  expect(clockAt(s("a", true), 30)).toEqual({ side: "right", left: 30 })
  expect(clockAt(s("a", true), 59)).toEqual({ side: "right", left: 1 })
  expect(clockAt(s("d", false), 10)).toEqual({ side: null, left: 20 })
})

it("định dạng phút:giây", () => {
  expect(formatClock(30)).toBe("0:30")
  expect(formatClock(5)).toBe("0:05")
  expect(formatClock(75)).toBe("1:15")
})
