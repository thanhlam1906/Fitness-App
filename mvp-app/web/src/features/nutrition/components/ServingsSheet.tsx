import { useState } from "react"
import { Sheet, SheetHeader, SHEET_FOCUS } from "@/components/ui/sheet"
import { ServingsStepper } from "@/components/ServingsStepper"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { addTotals } from "@/lib/food"
import { MEALS, type Meal, type Nutrients } from "@/features/nutrition/types"

const ZERO = { kcal: 0, proteinG: 0, carbG: 0, fatG: 0 }

/**
 * Chỉnh khẩu phần và bữa của một món (mockup khung 2b). Thêm món mới dùng nút "Lưu" ở đầu khung; sửa món có sẵn thì có
 * thêm nút xoá. Số dưới bước chỉnh do code nhân, chỉ để xem; server tính lại khi lưu.
 */
export function ServingsSheet({
  open,
  title,
  portion,
  initialServings,
  initialMeal,
  saving,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean
  title: string
  portion: Nutrients & { portionLabel: string }
  initialServings: number
  initialMeal: Meal
  saving: boolean
  onClose: () => void
  onSave: (servings: number, meal: Meal) => void
  onDelete?: () => void
}) {
  const [servings, setServings] = useState(initialServings)
  const [meal, setMeal] = useState(initialMeal)
  const t = addTotals(ZERO, [{ servings, ...portion }])

  return (
    <Sheet open={open} onClose={onClose} label={title} dismissible={!saving}>
      <SheetHeader
        title={title}
        onCancel={onClose}
        confirmLabel={saving ? "Đang lưu…" : "Lưu"}
        confirmDisabled={saving}
        onConfirm={() => onSave(servings, meal)}
      />
      <div className="px-4 pb-6">
        <p className="num text-center text-meta text-[var(--color-text-muted)]">
          1 khẩu phần là {portion.portionLabel}, {formatNumber(portion.kcal)} calo
        </p>
        <div className="my-3.5">
          <ServingsStepper value={servings} onChange={setServings} />
        </div>
        <div className="num grid grid-cols-4 text-center">
          {[
            [formatNumber(t.kcal), "calo"],
            [`${t.proteinG} g`, "đạm"],
            [`${t.carbG} g`, "tinh bột"],
            [`${t.fatG} g`, "béo"],
          ].map(([value, label]) => (
            <div key={label}>
              <div className="text-title font-bold">{value}</div>
              <div className="text-2xs text-[var(--color-text-muted)]">{label}</div>
            </div>
          ))}
        </div>
        <p className="mt-3.5 text-meta text-[var(--color-text-muted)]" id="meal-label">
          Bữa
        </p>
        <div role="radiogroup" aria-labelledby="meal-label" className="mt-2 grid grid-cols-4 gap-1.5">
          {MEALS.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={meal === m.value}
              onClick={() => setMeal(m.value)}
              className={cn(
                "h-9 rounded-[var(--radius-md)] text-meta font-semibold",
                meal === m.value ? "bg-[var(--color-accent)] text-[var(--color-accent-fg)]" : "bg-[var(--color-surface-2)]",
                SHEET_FOCUS,
              )}
            >
              {m.short}
            </button>
          ))}
        </div>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={saving}
            className={cn("mt-4 w-full py-2 text-sm font-semibold text-[var(--color-text-muted)]", SHEET_FOCUS)}
          >
            Xoá món khỏi ngày này
          </button>
        )}
      </div>
    </Sheet>
  )
}
