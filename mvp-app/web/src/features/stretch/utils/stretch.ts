import type { Stretch } from "@/features/stretch/types"

/** Giây của cả bài: bài hai bên giữ mỗi bên một lượt. */
function secondsOf(s: Stretch): number {
  return s.holdSeconds * (s.perSide ? 2 : 1)
}

export function minutesLabel(items: Stretch[]): string {
  const total = items.reduce((sum, s) => sum + secondsOf(s), 0)
  return `${items.length} bài, khoảng ${Math.max(1, Math.round(total / 60))} phút`
}

export function holdLabel(s: Stretch): string {
  return s.perSide ? `${s.holdSeconds} giây mỗi bên` : `${s.holdSeconds} giây`
}

export function actionLabel(items: Stretch[]): string {
  const done = items.filter((s) => s.done).length
  if (done === 0) return "Bắt đầu"
  return done === items.length ? "Làm lại" : "Tiếp tục"
}

/** Bài mở đầu khi bấm nút: bài đầu tiên chưa xong; xong hết thì làm lại từ bài 1. */
export function startIndex(items: Stretch[]): number {
  return Math.max(0, items.findIndex((s) => !s.done))
}

export type Clock = { side: "left" | "right" | null; left: number }

/** Đồng hồ sau `elapsed` giây của bài. Bài hai bên: nửa đầu là bên trái, nửa sau bên phải. */
export function clockAt(s: Stretch, elapsed: number): Clock {
  if (!s.perSide) return { side: null, left: s.holdSeconds - elapsed }
  return elapsed < s.holdSeconds
    ? { side: "left", left: s.holdSeconds - elapsed }
    : { side: "right", left: 2 * s.holdSeconds - elapsed }
}

export function isLastSecond(s: Stretch, elapsed: number): boolean {
  return elapsed + 1 >= secondsOf(s)
}

export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, "0")}`
}
