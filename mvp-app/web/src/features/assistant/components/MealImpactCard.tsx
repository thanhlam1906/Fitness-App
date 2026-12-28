import { useState } from "react"
import { Check, Search, X } from "lucide-react"
import { FoodPicker } from "@/components/FoodPicker"
import { IconText } from "@/components/StatusViews"
import { ServingsStepper } from "@/components/ServingsStepper"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { addTotals, defaultMeal, diffLabel } from "@/lib/food"
import { useLogMeal } from "@/features/assistant/api/useFoodPhoto"
import { CARD_FRAME } from "@/features/assistant/components/cardFrame"
import type { MealImpact, MealImpactItem } from "@/features/assistant/types"
import { useFoods } from "@/features/nutrition/api/useMeals"
import { MEALS, type Food, type Meal, type Totals } from "@/features/nutrition/types"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
const ROWS: { key: keyof Totals; label: string; unit: string }[] = [
  { key: "kcal", label: "Calo", unit: "" },
  { key: "proteinG", label: "Đạm", unit: " g" },
  { key: "carbG", label: "Tinh bột", unit: " g" },
  { key: "fatG", label: "Béo", unit: " g" },
]

function toItem(food: Food): MealImpactItem {
  return { foodId: food.id, nameVi: food.nameVi, portionLabel: food.portionLabel, servings: 1, kcal: food.kcal, proteinG: food.proteinG, carbG: food.carbG, fatG: food.fatG }
}

/**
 * Thẻ "Nếu ăn thêm" (mockup doc/mockup-thuc-don khung 3, 3b, 3c). Là xem thử: chỉ khi bấm "Thêm vào thực đơn hôm nay" mới ghi vào
 * thực đơn (thành món dự kiến, chưa tích đã ăn). Chỉnh khẩu phần, đổi món (AI nhận nhầm) hay bỏ món thì code tính lại từ số đã có; số ghi do server lấy từ DB.
 */
export function MealImpactCard({ impact, messageId, threadId }: { impact: MealImpact; messageId: string; threadId: string }) {
  const [items, setItems] = useState(impact.items)
  const [meal, setMeal] = useState<Meal>(() => defaultMeal(new Date()))
  // null = đóng; "add" = thêm món (thẻ món chưa có trong danh sách); số = đổi món ở vị trí đó.
  const [picking, setPicking] = useState<number | "add" | null>(null)
  const foods = useFoods()
  const log = useLogMeal(threadId, impact.date)

  if (impact.loggedMeal) {
    const label = MEALS.find((m) => m.value === impact.loggedMeal)?.label.toLowerCase()
    return (
      <div className={cn(CARD_FRAME, "mt-2")}>
        <p className="font-extrabold">{(impact.loggedItems ?? impact.items).map((i) => i.nameVi).join(", ")}</p>
        <p className="mt-2.5 flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-accent-tint)] px-2.5 py-2 text-meta font-semibold text-[var(--color-accent)]">
          <Check aria-hidden className="size-3.5" strokeWidth={3} />
          Đã thêm vào {label}
        </p>
      </div>
    )
  }

  const after = addTotals(impact.before, items)
  const target = impact.target

  function pick(food: Food) {
    setItems(picking === "add" || picking === null ? [...items, toItem(food)] : items.map((it, i) => (i === picking ? { ...toItem(food), servings: it.servings } : it)))
    setPicking(null)
  }

  return (
    <div className={cn(CARD_FRAME, "mt-2")}>
      {items.length === 0 ? (
        <>
          <p className="font-extrabold">Chọn món gần giống nhất</p>
          <Button variant="secondary" size="sm" className="mt-2.5 w-full" onClick={() => setPicking("add")}>
            <Search aria-hidden className="size-4" />
            Chọn món
          </Button>
        </>
      ) : (
        <>
          <p className="font-extrabold">Nếu ăn thêm</p>
          <ul>
            {items.map((it, i) => (
              <li key={`${it.foodId}-${i}`} className="flex items-center gap-2 border-b border-[var(--color-border)] py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{it.nameVi}</span>
                  <span className="num flex gap-2 text-xs text-[var(--color-text-muted)]">
                    <span>{it.portionLabel}</span>
                    <span>
                      <b className="font-semibold text-[var(--color-text)]">{formatNumber(it.kcal)}</b> calo
                    </span>
                  </span>
                </span>
                <ServingsStepper size="sm" value={it.servings} onChange={(servings) => setItems(items.map((x, j) => (j === i ? { ...x, servings } : x)))} />
                <button type="button" aria-label={`Đổi ${it.nameVi}`} onClick={() => setPicking(i)} className={cn("text-meta font-semibold text-[var(--color-accent)]", FOCUS)}>
                  Đổi
                </button>
                <button type="button" aria-label={`Bỏ ${it.nameVi}`} onClick={() => setItems(items.filter((_, j) => j !== i))} className={cn("p-0.5 text-[var(--color-text-muted)]", FOCUS)}>
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <table className="num mt-2.5 w-full text-meta">
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.key}>
                  <th scope="row" className="py-0.5 text-left font-normal text-[var(--color-text-muted)]">
                    {r.label}
                  </th>
                  <td className="py-0.5 text-right">
                    {formatNumber(impact.before[r.key])} → <b>{formatNumber(after[r.key])}</b>
                    {target && (
                      <span className="text-xs text-[var(--color-text-muted)]">
                        {" "}
                        / {formatNumber(target[r.key])}
                        {r.unit}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {target && (
            <p className="num mt-1.5 text-meta text-[var(--color-text-muted)]">
              {capitalize(diffLabel(after.kcal, target.kcal))} calo so với mức nên ăn hôm nay.
            </p>
          )}
          <p className="mt-2.5 text-meta text-[var(--color-text-muted)]" id={`meal-${messageId}`}>
            Ghi vào bữa
          </p>
          <div role="radiogroup" aria-labelledby={`meal-${messageId}`} className="mt-1.5 grid grid-cols-4 gap-1.5">
            {MEALS.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={meal === m.value}
                onClick={() => setMeal(m.value)}
                className={cn("h-9 rounded-[var(--radius-md)] text-meta font-semibold", meal === m.value ? "bg-[var(--color-accent)] text-[var(--color-accent-fg)]" : "bg-[var(--color-surface-2)]", FOCUS)}
              >
                {m.short}
              </button>
            ))}
          </div>
          <Button
            className="mt-3 w-full"
            size="sm"
            disabled={log.isPending}
            onClick={() => log.mutate({ messageId, meal, items: items.map((it) => ({ foodId: it.foodId, servings: it.servings })) })}
          >
            {log.isPending ? "Đang thêm…" : "Thêm vào thực đơn hôm nay"}
          </Button>
          {log.isError && <IconText className="mt-2">{log.error.message}</IconText>}
        </>
      )}
      {picking !== null && (
        <FoodPicker open title={picking === "add" ? "Chọn món" : "Đổi món"} foods={foods.data} onClose={() => setPicking(null)} onPick={pick} />
      )}
    </div>
  )
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
