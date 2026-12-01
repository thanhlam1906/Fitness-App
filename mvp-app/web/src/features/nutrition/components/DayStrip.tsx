import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/cn"
import { parseIso } from "@/features/schedule/utils/weeks"

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"

/** Dải 7 ngày của một tuần (mockup khung 1): chấm dưới ngày = ngày đó có món. Mũi tên sang tuần trước, sau. */
export function DayStrip({
  days,
  selected,
  hasMeals,
  onSelect,
  onShiftWeek,
}: {
  days: string[]
  selected: string
  hasMeals: (iso: string) => boolean
  onSelect: (iso: string) => void
  onShiftWeek?: (dir: 1 | -1) => void
}) {
  return (
    <div className="flex items-center gap-1">
      {onShiftWeek && (
        <button type="button" aria-label="Tuần trước" onClick={() => onShiftWeek(-1)} className={cn("rounded-md p-1 text-[var(--color-text-muted)]", FOCUS)}>
          <ChevronLeft aria-hidden className="size-4" />
        </button>
      )}
      <div className="grid flex-1 grid-cols-7 gap-1">
        {days.map((iso) => {
          const date = parseIso(iso)
          const current = iso === selected
          return (
            <button
              key={iso}
              type="button"
              aria-pressed={current}
              aria-label={`${WEEKDAY[date.getDay()]} ${date.getDate()}/${date.getMonth() + 1}`}
              onClick={() => onSelect(iso)}
              className={cn(
                "rounded-[var(--radius-md)] pt-1.5 pb-2 text-center text-xs",
                current ? "bg-[var(--color-accent)] text-[var(--color-accent-fg)]" : "text-[var(--color-text-muted)]",
                FOCUS,
              )}
            >
              {WEEKDAY[date.getDay()]}
              <b className={cn("num mt-0.5 block text-base", !current && "text-[var(--color-text)]")}>{date.getDate()}</b>
              <i
                aria-hidden
                className={cn(
                  "mx-auto mt-1 block size-1 rounded-full",
                  hasMeals(iso) ? (current ? "bg-[var(--color-accent-fg)]" : "bg-[var(--color-text-muted)]") : "bg-transparent",
                )}
              />
            </button>
          )
        })}
      </div>
      {onShiftWeek && (
        <button type="button" aria-label="Tuần sau" onClick={() => onShiftWeek(1)} className={cn("rounded-md p-1 text-[var(--color-text-muted)]", FOCUS)}>
          <ChevronRight aria-hidden className="size-4" />
        </button>
      )}
    </div>
  )
}
