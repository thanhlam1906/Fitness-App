import { z } from "@/lib/zodSetup"
import type { Food } from "@/features/nutrition/types"

/** Loại món (V31): trợ lý lên thực đơn không tự chọn đồ ngọt, bữa chính phải có món chính, đồ uống giữ 1 ly. */
export const FOOD_KINDS = [
  { value: "MAIN", label: "Món chính" },
  { value: "SIDE", label: "Món kèm" },
  { value: "FRUIT", label: "Trái cây" },
  { value: "DRINK", label: "Đồ uống" },
  { value: "SWEET", label: "Đồ ngọt" },
  { value: "VEG", label: "Rau" },
] as const

export type FoodKind = (typeof FOOD_KINDS)[number]["value"]
export type AdminFood = Food & { kind: FoodKind; ingredients: string }

const amount = z.coerce
  .number({ message: "Nhập một số" })
  .refine((n) => Number.isFinite(n), "Nhập một số")
  .refine((n) => n >= 0, "Không được âm")

/** Form món ăn của admin (design-thuc-don-v1 §5.3). Nguồn bắt buộc: mỗi con số phải chỉ ra được lấy từ đâu (§5.2). */
export const foodSchema = z.object({
  nameVi: z.string().trim().min(1, "Cần tên món").max(120, "Tối đa 120 ký tự"),
  portionLabel: z.string().trim().min(1, "Cần ghi một khẩu phần là bao nhiêu").max(60, "Tối đa 60 ký tự"),
  kcal: amount,
  proteinG: amount,
  carbG: amount,
  fatG: amount,
  source: z.string().trim().min(1, "Cần ghi nguồn số liệu").max(500, "Tối đa 500 ký tự"),
  // Món mới để trống cho admin tự chọn: đoán sẵn một loại thì dễ lưu nhầm đồ ngọt thành món chính.
  kind: z.string().refine((v) => FOOD_KINDS.some((k) => k.value === v), "Chọn loại món"),
  // V32: trợ lý tránh món dính Không ăn, Dị ứng theo cả nguyên liệu, không chỉ theo tên ("Bánh mì thịt" có thịt heo).
  ingredients: z.string().trim().max(300, "Tối đa 300 ký tự"),
})

export type FoodFormInput = z.input<typeof foodSchema>
export type FoodFormValues = z.output<typeof foodSchema>
