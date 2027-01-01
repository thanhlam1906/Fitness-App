/** Mức ăn theo ngày (GET /meals/history) và toạ độ biểu đồ. App mobile dùng chung file này. */

export type MealHistory = {
  /** Mức đang dùng, null khi hồ sơ thiếu số đo. */
  targetKcal: number | null
  /** Cũ trước, hôm nay cuối. eatenKcal null: ngày đó chưa tích món nào. */
  days: { date: string; eatenKcal: number | null }[]
}

/** Số ngày của biểu đồ, máy chủ chỉ nhận hai số này. */
export type HistoryRange = 7 | 30

export type ChartBox = { width: number; height: number; left: number; right: number; top: number; bottom: number }

const STEP = 500
const MAX_STEPS = 4

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * Điểm, đường, mức và mốc trục của biểu đồ calo đã ăn; null khi chưa tích ngày nào. Ngày chưa tích làm đứt đường: không
 * biết hôm đó ăn gì, vẽ 0 là vẽ sai. Vẽ tay bằng SVG, không thêm thư viện.
 */
export function eatenChart(days: MealHistory["days"], targetKcal: number | null, box: ChartBox) {
  const eaten = days.flatMap((d) => (d.eatenKcal === null ? [] : [d.eatenKcal]))
  if (eaten.length === 0) return null

  const values = targetKcal === null ? eaten : [...eaten, targetKcal]
  const min = Math.min(...values)
  const max = Math.max(...values)
  // Mốc chẵn 500 calo, khoảng rộng quá thì thưa ra để tối đa 5 đường lưới.
  let step = STEP
  while (Math.ceil(max / step) - Math.floor(min / step) > MAX_STEPS) step += STEP
  let low = Math.floor(min / step) * step
  let high = Math.ceil(max / step) * step
  // Mọi số bằng đúng một mốc: nới hai đầu, không chia cho 0.
  if (low === high) {
    low = Math.max(0, low - step)
    high += step
  }

  const x = (i: number) =>
    days.length === 1
      ? (box.left + box.width - box.right) / 2
      : box.left + (i * (box.width - box.left - box.right)) / (days.length - 1)
  const floor = box.height - box.bottom
  const y = (kcal: number) => floor - ((kcal - low) / (high - low)) * (floor - box.top)

  const points: { x: number; y: number; kcal: number; date: string }[] = []
  let path = ""
  let pen = "M"
  days.forEach((d, i) => {
    if (d.eatenKcal === null) {
      pen = "M"
      return
    }
    const p = { x: round1(x(i)), y: round1(y(d.eatenKcal)), kcal: d.eatenKcal, date: d.date }
    points.push(p)
    path += `${pen}${p.x} ${p.y} `
    pen = "L"
  })

  return {
    points,
    path: path.trim(),
    targetY: targetKcal === null ? null : round1(y(targetKcal)),
    ticks: Array.from({ length: (high - low) / step + 1 }, (_, i) => ({ kcal: low + i * step, y: round1(y(low + i * step)) })),
  }
}
