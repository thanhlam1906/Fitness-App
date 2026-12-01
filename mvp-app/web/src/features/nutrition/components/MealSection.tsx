import { Check, Plus } from "lucide-react"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { lineKcal, servingsLabel } from "@/lib/food"
import type { MealEntry } from "@/features/nutrition/types"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"

/** Một bữa (mockup khung 1): ô vuông tích đã ăn, bấm tên món để sửa, "Thêm món" ở cuối. */
export function MealSection({
  label,
  entries,
  onToggle,
  onEdit,
  onAdd,
}: {
  label: string
  entries: MealEntry[]
  onToggle: (entry: MealEntry) => void
  onEdit: (entry: MealEntry) => void
  onAdd: () => void
}) {
  const total = entries.reduce((sum, e) => sum + lineKcal(e), 0)
  return (
    <section aria-label={label} className="mt-4.5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-title font-bold">{label}</h2>
        {entries.length > 0 && <span className="num text-meta text-[var(--color-text-muted)]">{formatNumber(total)} calo</span>}
      </div>
      <ul>
        {entries.map((e) => (
          <li key={e.id} className="flex items-center gap-2.5 border-b border-[var(--color-border)] py-2.5">
            <label className={cn("relative grid size-5.5 shrink-0 cursor-pointer place-items-center rounded-[6px] border-[1.5px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-accent)]", e.eaten ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-accent-fg)]" : "border-[var(--color-text-muted)]")}>
              <input
                type="checkbox"
                aria-label={`Đã ăn ${e.foodName}`}
                checked={e.eaten}
                onChange={() => onToggle(e)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              {e.eaten && <Check aria-hidden className="size-3.5" strokeWidth={3} />}
            </label>
            <button type="button" onClick={() => onEdit(e)} className={cn("min-w-0 flex-1 text-left", FOCUS)}>
              <span className="block text-base">{e.foodName}</span>
              <span className="block text-xs text-[var(--color-text-muted)]">
                {servingsLabel(e.servings, e.portionLabel)}
              </span>
            </button>
            <span className="num text-sm text-[var(--color-text-muted)]">{formatNumber(lineKcal(e))}</span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onAdd} className={cn("flex items-center gap-1.5 py-2.5 text-sm font-semibold text-[var(--color-accent)]", FOCUS)}>
        <Plus aria-hidden className="size-4" />
        Thêm món
      </button>
    </section>
  )
}
