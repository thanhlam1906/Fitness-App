import { describe, expect, it } from "vitest"
import type { Food } from "@/features/nutrition/types"
import { addTotals, defaultMeal, diffLabel, filterFoods, formatServings, lineKcal, servingsLabel } from "./food"

const at = (h: number, m: number) => new Date(2026, 11, 1, h, m)

describe("defaultMeal: bữa chọn sẵn theo giờ (design-thuc-don-v1 §8.2)", () => {
  it.each([
    [at(9, 59), "BREAKFAST"],
    [at(10, 0), "LUNCH"],
    [at(13, 59), "LUNCH"],
    [at(14, 0), "SNACK"],
    [at(16, 59), "SNACK"],
    [at(17, 0), "DINNER"],
  ])("%s → %s", (date, meal) => {
    expect(defaultMeal(date)).toBe(meal)
  })
})

describe("cộng calo", () => {
  const tea = { servings: 1.5, kcal: 450, proteinG: 10, carbG: 20.4, fatG: 5 }

  it("làm tròn như backend: 450 × 1,5 = 675", () => {
    expect(lineKcal(tea)).toBe(675)
    expect(addTotals({ kcal: 100, proteinG: 1, carbG: 2, fatG: 3 }, [tea])).toEqual({
      kcal: 775,
      proteinG: 16,
      carbG: 33,
      fatG: 11,
    })
  })

  it("khẩu phần in kiểu Việt", () => {
    expect(formatServings(1.5)).toBe("1,5")
    expect(formatServings(2)).toBe("2")
  })

  it("còn hay vượt so với mức nên ăn", () => {
    expect(diffLabel(2150, 2810)).toBe("còn 660")
    expect(diffLabel(3050, 2810)).toBe("vượt 240")
    expect(diffLabel(1200, 1200)).toBe("còn 0")
  })
})

describe("filterFoods", () => {
  const food = (nameVi: string) => ({ nameVi }) as Food
  const foods = [food("Phở bò"), food("Phở gà"), food("Bún bò Huế"), food("Trà sữa trân châu")]

  it("gõ không dấu, từng từ", () => {
    expect(filterFoods(foods, "pho bo").map((f) => f.nameVi)).toEqual(["Phở bò"])
    expect(filterFoods(foods, "bo").map((f) => f.nameVi)).toEqual(["Phở bò", "Bún bò Huế"])
  })

  it("ô trống thì ra hết", () => {
    expect(filterFoods(foods, "  ")).toHaveLength(4)
  })
})

describe("servingsLabel", () => {
  it("nhãn bắt đầu bằng 1 thì thay số", () => {
    expect(servingsLabel(1.5, "1 tô")).toBe("1,5 tô")
    expect(servingsLabel(1, "1 tô lớn 600 ml")).toBe("1 tô lớn 600 ml")
  })

  it("nhãn khác thì ghi số lần", () => {
    expect(servingsLabel(2, "100 g")).toBe("2 × 100 g")
    expect(servingsLabel(1, "100 g")).toBe("100 g")
  })
})
