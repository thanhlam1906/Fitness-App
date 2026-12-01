import { Info } from "lucide-react"
import { Link } from "react-router"
import { WrongFeedbackButton } from "@/features/feedback/components/WrongFeedbackButton"
import { formatNumber } from "@/lib/format"
import { diffLabel } from "@/lib/food"
import { basisLine } from "@/features/nutrition/utils/meals"
import type { MealDay, Totals } from "@/features/nutrition/types"

const MACROS: { key: keyof Totals; label: string }[] = [
  { key: "proteinG", label: "Đạm" },
  { key: "carbG", label: "Tinh bột" },
  { key: "fatG", label: "Béo" },
]

/**
 * Hai tổng của ngày (mockup khung 1, 1b): Dự kiến cả ngày (mọi món) và Đã ăn (món đã tích), so với mức nên ăn.
 * Vượt mức chỉ ghi "vượt N", thanh đầy, không đổi màu (spec §2: không phán xét).
 */
export function TotalsPanel({ day }: { day: MealDay }) {
  const { planned, eaten, target } = day
  const pct = (v: number) => (target ? Math.min(100, (v / target.kcal) * 100) : 0)

  return (
    <section aria-label="Tổng cả ngày" className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5">
      <p className="text-meta text-[var(--color-text-muted)]">Dự kiến cả ngày</p>
      <p className="mt-0.5 flex items-baseline gap-1.5">
        <b className="num text-page leading-none font-extrabold tracking-[-0.02em]">{formatNumber(planned.kcal)}</b>
        <span className="num text-title text-[var(--color-text-muted)]">
          {target ? `/ ${formatNumber(target.kcal)} calo · ${diffLabel(planned.kcal, target.kcal)}` : "calo"}
        </span>
      </p>
      {target && (
        <div aria-hidden className="relative mt-2 h-2 overflow-hidden rounded-full bg-[var(--color-surface-2)]">
          <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-accent)] opacity-35" style={{ width: `${pct(planned.kcal)}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-accent)]" style={{ width: `${pct(eaten.kcal)}%` }} />
        </div>
      )}
      <p className="num mt-2 flex gap-3.5 text-xs text-[var(--color-text-muted)]">
        <span>Đã ăn {formatNumber(eaten.kcal)}</span>
        <span>Còn trong thực đơn {formatNumber(planned.kcal - eaten.kcal)}</span>
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {MACROS.map((m) => (
          <div key={m.key} className="rounded-[var(--radius-md)] bg-[var(--color-surface-2)] px-2.5 py-2">
            <p className="text-xs text-[var(--color-text-muted)]">{m.label}</p>
            <p className="num mt-0.5 text-title font-bold">
              {formatNumber(planned[m.key])}{" "}
              <span className="text-xs font-normal text-[var(--color-text-muted)]">
                {target ? `/ ${formatNumber(target[m.key])} g` : "g"}
              </span>
            </p>
          </div>
        ))}
      </div>
      {target ? (
        <div className="mt-2.5 space-y-1">
          <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">{basisLine(target)}</p>
          <WrongFeedbackButton source={{ nutritionTarget: true }} />
        </div>
      ) : (
        <p className="mt-2.5 flex items-start gap-2.5 rounded-[var(--radius-md)] bg-[var(--color-surface-2)] px-3 py-2.5 text-meta">
          <Info aria-hidden className="mt-[0.15em] size-[1.2em] shrink-0 text-[var(--color-accent)]" />
          <span>
            Điền chiều cao, cân nặng và năm sinh ở{" "}
            <Link to="/settings/profile" className="text-[var(--color-accent)] underline-offset-2 hover:underline">
              Hồ sơ
            </Link>{" "}
            để biết mức nên ăn.
          </span>
        </p>
      )}
    </section>
  )
}
