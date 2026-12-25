import { z } from "@/lib/zodSetup"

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
})

export type FoodFormInput = z.input<typeof foodSchema>
export type FoodFormValues = z.output<typeof foodSchema>
