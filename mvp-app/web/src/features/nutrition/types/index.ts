/** Kiểu API của thực đơn (doc/design-thuc-don-v1.md §5–§7). Số calo, gram là của MỘT khẩu phần. */

export type Meal = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK"

export const MEALS: { value: Meal; label: string; short: string }[] = [
  { value: "BREAKFAST", label: "Bữa sáng", short: "Sáng" },
  { value: "LUNCH", label: "Bữa trưa", short: "Trưa" },
  { value: "DINNER", label: "Bữa tối", short: "Tối" },
  { value: "SNACK", label: "Bữa phụ", short: "Phụ" },
]

export type Nutrients = { kcal: number; proteinG: number; carbG: number; fatG: number }

export type Food = Nutrients & {
  id: string
  nameVi: string
  portionLabel: string
  source: string
  active: boolean
}

export type MealEntry = Nutrients & {
  id: string
  date: string
  meal: Meal
  foodId: string
  foodName: string
  portionLabel: string
  servings: number
  eaten: boolean
}

/** Tổng đã làm tròn tới số nguyên. */
export type Totals = Nutrients

/** Mức ăn đang dùng. custom: người dùng tự đặt; suggested: số gợi ý từ hồ sơ, null khi hồ sơ thiếu. */
export type NutritionTarget = Totals & {
  custom: boolean
  suggested: Totals | null
  /** Đầu vào của số gợi ý; null khi chỉ có số tự đặt. */
  basis: {
    weightKg: number
    heightCm: number
    age: number
    gender: string | null
    sessionsPerWeek: number
    goal: string | null
    activityFactor: number
    goalFactor: number
    formula: "MIFFLIN" | "KATCH"
    bodyFatPct: number | null
  } | null
}

/** Mục Dinh dưỡng trong Hồ sơ. minKcal: sàn calo theo giới tính. */
export type NutritionSettings = {
  meals: Meal[]
  avoid: string[]
  allergies: string[]
  minKcal: number
  target: NutritionTarget | null
}

export type MealDay = {
  date: string
  entries: MealEntry[]
  /** Dự kiến cả ngày: mọi món. */
  planned: Totals
  /** Món đã đánh dấu đã ăn. */
  eaten: Totals
  /** null khi hồ sơ thiếu cân nặng, chiều cao hay năm sinh. */
  target: NutritionTarget | null
}

export type MealAddItem = { meal: Meal; foodId: string; servings: number; eaten: boolean }
