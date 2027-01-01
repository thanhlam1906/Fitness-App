import { useState } from "react"
import { Copy } from "lucide-react"
import { useSearchParams } from "react-router"
import { FoodPicker } from "@/components/FoodPicker"
import { IconText } from "@/components/StatusViews"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/cn"
import { parseIso, toIso } from "@/features/schedule/utils/weeks"
import {
  useAddMeals,
  useCopyDay,
  useDeleteMeal,
  useFoods,
  useMealDay,
  usePatchMeal,
  useWeekMeals,
} from "@/features/nutrition/api/useMeals"
import { CopyDaySheet } from "@/features/nutrition/components/CopyDaySheet"
import { DayStrip } from "@/features/nutrition/components/DayStrip"
import { EatenChart } from "@/features/nutrition/components/EatenChart"
import { MealSection } from "@/features/nutrition/components/MealSection"
import { ServingsSheet } from "@/features/nutrition/components/ServingsSheet"
import { TotalsPanel } from "@/features/nutrition/components/TotalsPanel"
import { MEALS, type Food, type Meal, type MealEntry } from "@/features/nutrition/types"

/** Thứ Hai đầu tuần của một ngày, rồi 7 ngày liền. */
function weekOf(iso: string): string[] {
  const d = parseIso(iso)
  const monday = new Date(d)
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday)
    day.setDate(monday.getDate() + i)
    return toIso(day)
  })
}

type Editing = { kind: "new"; food: Food; meal: Meal } | { kind: "edit"; entry: MealEntry }

/**
 * Tab Thực đơn (doc/design-thuc-don-v1.md §7, mockup doc/mockup-thuc-don đã duyệt 12-01). Mỗi ngày một thực đơn, chọn
 * món từ danh sách admin quản lý; tổng do server cộng, web chỉ cộng tạm trong lúc chờ (useMeals.ts).
 */
export function MealsPage() {
  // "Xem thực đơn" trên thẻ trợ lý mở đúng ngày đầu của thẻ (design-dinh-duong-v1 §7.3).
  const [params] = useSearchParams()
  const [date, setDate] = useState(() => {
    const asked = params.get("date")
    return asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : toIso(new Date())
  })
  const days = weekOf(date)
  const week = useWeekMeals(days)
  const day = useMealDay(date)
  const foods = useFoods()
  const add = useAddMeals(date)
  const patch = usePatchMeal(date)
  const remove = useDeleteMeal(date)
  const copy = useCopyDay(date)

  const [pickFor, setPickFor] = useState<Meal | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [copyOpen, setCopyOpen] = useState(false)
  const error = add.error ?? patch.error ?? remove.error ?? copy.error

  function shiftWeek(dir: 1 | -1) {
    const d = parseIso(date)
    d.setDate(d.getDate() + dir * 7)
    setDate(toIso(d))
  }

  function save(servings: number, meal: Meal) {
    if (!editing) return
    const done = { onSuccess: () => setEditing(null) }
    if (editing.kind === "new") {
      add.mutate([{ meal, foodId: editing.food.id, servings, eaten: false }], done)
    } else {
      patch.mutate({ id: editing.entry.id, servings, meal }, done)
    }
  }

  return (
    <div>
      <h1 className="text-page leading-tight font-extrabold tracking-[-0.02em]">Thực đơn</h1>
      <div className="mt-3.5">
        <DayStrip
          days={days}
          selected={date}
          hasMeals={(iso) => (week[days.indexOf(iso)]?.data?.entries.length ?? 0) > 0}
          onSelect={setDate}
          onShiftWeek={shiftWeek}
        />
      </div>

      {error && <IconText className="mt-3">{error.message}</IconText>}

      {day.isPending ? (
        <div role="status" aria-label="Đang tải" className="mt-3">
          <Skeleton className="h-44 rounded-[var(--radius-lg)]" />
          {MEALS.map((m) => (
            <div key={m.value} className="mt-4.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-10" />
            </div>
          ))}
        </div>
      ) : day.isError ? (
        <IconText className="mt-4">{day.error.message}</IconText>
      ) : (
        <div className="mt-3">
          <TotalsPanel day={day.data} />
          {MEALS.map((m) => (
            <MealSection
              key={m.value}
              label={m.label}
              entries={day.data.entries.filter((e) => e.meal === m.value)}
              onToggle={(e) => patch.mutate({ id: e.id, eaten: !e.eaten })}
              onEdit={(entry) => setEditing({ kind: "edit", entry })}
              onAdd={() => setPickFor(m.value)}
            />
          ))}
          <button
            type="button"
            onClick={() => setCopyOpen(true)}
            className={cn(
              "mt-4.5 flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-semibold",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]",
            )}
          >
            <Copy aria-hidden className="size-4" />
            Chép từ ngày khác
          </button>
        </div>
      )}

      <EatenChart />

      {pickFor && (
        <FoodPicker
          open
          title={`Thêm vào ${MEALS.find((m) => m.value === pickFor)?.label.toLowerCase()}`}
          foods={foods.data}
          onClose={() => setPickFor(null)}
          onPick={(food) => {
            setPickFor(null)
            setEditing({ kind: "new", food, meal: pickFor })
          }}
        />
      )}

      {editing && (
        <ServingsSheet
          key={editing.kind === "new" ? editing.food.id : editing.entry.id}
          open
          title={editing.kind === "new" ? editing.food.nameVi : editing.entry.foodName}
          portion={editing.kind === "new" ? editing.food : editing.entry}
          initialServings={editing.kind === "new" ? 1 : editing.entry.servings}
          initialMeal={editing.kind === "new" ? editing.meal : editing.entry.meal}
          saving={add.isPending || patch.isPending || remove.isPending}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={
            editing.kind === "edit"
              ? () => remove.mutate(editing.entry.id, { onSuccess: () => setEditing(null) })
              : undefined
          }
        />
      )}

      {copyOpen && (
        <CopyDaySheet
          open
          to={date}
          copying={copy.isPending}
          onClose={() => setCopyOpen(false)}
          onCopy={(from) => copy.mutate(from, { onSuccess: () => setCopyOpen(false) })}
        />
      )}
    </div>
  )
}
