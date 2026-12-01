/** Tính và lọc món dùng chung cho tab Thực đơn và thẻ "Nếu ăn thêm" của trợ lý (design-thuc-don-v1 §7, §8.2). */
import { formatNumber } from "@/lib/format"
import { normalizeVi } from "@/lib/exerciseFilter"
import type { Food, Meal, Totals } from "@/features/nutrition/types"

type Portion = { servings: number; kcal: number; proteinG: number; carbG: number; fatG: number }

/** Bữa chọn sẵn khi ghi món theo giờ trên máy (design-thuc-don-v1 §8.2). */
export function defaultMeal(now: Date): Meal {
  const h = now.getHours()
  if (h < 10) return "BREAKFAST"
  if (h < 14) return "LUNCH"
  if (h < 17) return "SNACK"
  return "DINNER"
}

/** Calo một dòng: khẩu phần × calo một khẩu phần, làm tròn như backend. */
export function lineKcal(p: Portion): number {
  return Math.round(p.servings * p.kcal)
}

/**
 * Tổng sau khi thêm món: cộng từ tổng đã làm tròn người tập đang thấy, như NutrientSum của backend. Chỉ dùng để hiện
 * lúc chỉnh khẩu phần trên thẻ; số ghi vào thực đơn vẫn do server tính.
 */
export function addTotals(base: Totals, items: Portion[]): Totals {
  const sum = (pick: (p: Portion) => number, start: number) =>
    Math.round(items.reduce((acc, p) => acc + p.servings * pick(p), start))
  return {
    kcal: sum((p) => p.kcal, base.kcal),
    proteinG: sum((p) => p.proteinG, base.proteinG),
    carbG: sum((p) => p.carbG, base.carbG),
    fatG: sum((p) => p.fatG, base.fatG),
  }
}

export function formatServings(servings: number): string {
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(servings)
}

/** "1,5 tô" từ khẩu phần 1,5 và nhãn "1 tô"; nhãn không bắt đầu bằng "1 " (vd "100 g") thì "2 × 100 g". */
export function servingsLabel(servings: number, portionLabel: string): string {
  if (servings === 1) return portionLabel
  return portionLabel.startsWith("1 ")
    ? `${formatServings(servings)} ${portionLabel.slice(2)}`
    : `${formatServings(servings)} × ${portionLabel}`
}

/** "còn 660" hay "vượt 240": chỉ nêu số chênh, không phán xét (spec §2). */
export function diffLabel(value: number, target: number): string {
  return value <= target ? `còn ${formatNumber(target - value)}` : `vượt ${formatNumber(value - target)}`
}

/** Lọc món theo từng từ đã bỏ dấu: "pho bo" ra "Phở bò". */
export function filterFoods<T extends Pick<Food, "nameVi">>(foods: T[], query: string): T[] {
  const words = normalizeVi(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return foods
  return foods.filter((f) => {
    const name = normalizeVi(f.nameVi)
    return words.every((w) => name.includes(w))
  })
}
