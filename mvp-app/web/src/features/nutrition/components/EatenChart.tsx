import { useState } from "react"
import { ChartLine } from "lucide-react"
import { IconText } from "@/components/StatusViews"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/cn"
import { formatDayMonthShort, formatNumber } from "@/lib/format"
import { useMealHistory } from "@/features/nutrition/api/useMeals"
import { eatenChart, type HistoryRange } from "@/features/nutrition/utils/history"

const RANGES: HistoryRange[] = [7, 30]
// Ngang là phần nghìn (SVG giãn theo thẻ), dọc là px; chữ và chấm đặt bằng HTML để không bị méo khi giãn.
const BOX = { width: 1000, height: 160, left: 12, right: 12, top: 12, bottom: 12 }

/**
 * Biểu đồ mức ăn dưới tab Thực đơn (design-ghep-bua-v1, mockup doc/mockup-ghep-bua đã duyệt 01-01): đường liền là calo
 * đã ăn từng ngày, đường đứt là mức đang dùng. Khoảng ngày luôn kết thúc hôm nay, không theo ngày đang xem.
 */
export function EatenChart() {
  const [range, setRange] = useState<HistoryRange>(7)
  const history = useMealHistory(range)
  const [picked, setPicked] = useState<string | null>(null)

  return (
    <section className="mt-4.5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold">Mức ăn</h2>
        <div role="group" aria-label="Khoảng thời gian" className="flex gap-1">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={cn(
                "num h-8 rounded-[var(--radius-md)] px-2.5 text-meta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]",
                range === r
                  ? "bg-[var(--color-accent)] font-bold text-[var(--color-accent-fg)]"
                  : "bg-[var(--color-surface-2)] text-[var(--color-text-muted)]",
              )}
            >
              {r} ngày
            </button>
          ))}
        </div>
      </div>
      {history.isPending ? (
        <div role="status" aria-label="Đang tải">
          <Skeleton className="mt-3 h-44" />
        </div>
      ) : history.isError ? (
        <IconText className="mt-3">{history.error.message}</IconText>
      ) : (
        <Plot history={history.data} picked={picked} onPick={setPicked} />
      )}
    </section>
  )
}

function Plot({
  history,
  picked,
  onPick,
}: {
  history: NonNullable<ReturnType<typeof useMealHistory>["data"]>
  picked: string | null
  onPick: (date: string | null) => void
}) {
  const chart = eatenChart(history.days, history.targetKcal, BOX)
  if (!chart) {
    return (
      <IconText icon={ChartLine} tone="muted" className="justify-center py-8 text-xs">
        Tích món đã ăn để xem biểu đồ
      </IconText>
    )
  }
  const { days, targetKcal } = history
  const at = chart.points.find((p) => p.date === picked)

  return (
    <div className="mt-3 flex gap-2">
      <div aria-hidden className="num relative w-9 text-2xs text-[var(--color-text-muted)]" style={{ height: BOX.height }}>
        {chart.ticks.map((t) => (
          <span key={t.kcal} className="absolute right-0 -translate-y-1/2" style={{ top: t.y }}>
            {formatNumber(t.kcal)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height: BOX.height }} onMouseLeave={() => onPick(null)}>
          <svg
            viewBox={`0 0 ${BOX.width} ${BOX.height}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Calo đã ăn ${days.length} ngày gần nhất${targetKcal === null ? "" : `, mức ${formatNumber(targetKcal)} calo`}`}
            className="absolute inset-0 size-full"
          >
            {chart.ticks.map((t) => (
              <line key={t.kcal} x1="0" x2={BOX.width} y1={t.y} y2={t.y} stroke="var(--color-border)" vectorEffect="non-scaling-stroke" />
            ))}
            {chart.targetY !== null && (
              <line
                x1="0"
                x2={BOX.width}
                y1={chart.targetY}
                y2={chart.targetY}
                stroke="var(--color-text-muted)"
                strokeWidth="1.5"
                strokeDasharray="6 5"
                vectorEffect="non-scaling-stroke"
              />
            )}
            <path
              d={chart.path}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {chart.points.map((p) => (
            <button
              key={p.date}
              type="button"
              aria-label={`${formatDayMonthShort(p.date)}: ${formatNumber(p.kcal)} calo`}
              onMouseEnter={() => onPick(p.date)}
              onFocus={() => onPick(p.date)}
              onClick={() => onPick(p.date)}
              className="absolute flex h-6 w-3 -translate-x-1/2 -translate-y-1/2 items-center justify-center focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
              style={{ left: `${(p.x / BOX.width) * 100}%`, top: p.y }}
            >
              <span className={cn("rounded-full bg-[var(--color-accent)]", days.length > 7 ? "size-1.5" : "size-2.5")} />
            </button>
          ))}
          {at && (
            <p
              role="status"
              className="num pointer-events-none absolute z-10 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2 py-1 text-xs font-bold whitespace-nowrap shadow-lg"
              // Nửa phải thì hộp nằm bên trái điểm để không tràn khỏi thẻ.
              style={{
                left: `${(at.x / BOX.width) * 100}%`,
                top: at.y,
                transform: `translate(${at.x > BOX.width / 2 ? "-100%" : "0"}, -140%)`,
              }}
            >
              {formatDayMonthShort(at.date)}: {formatNumber(at.kcal)} calo
            </p>
          )}
        </div>
        <div aria-hidden className="num mt-1 flex justify-between text-2xs text-[var(--color-text-muted)]">
          {[0, Math.floor(days.length / 2), days.length - 1].map((i) => (
            <span key={i}>{formatDayMonthShort(days[i].date)}</span>
          ))}
        </div>
      </div>
    </div>
  )
}
