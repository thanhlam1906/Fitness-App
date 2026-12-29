import { useState } from "react"
import { Link } from "react-router"
import { Check, ChevronDown, ChevronUp, TriangleAlert } from "lucide-react"
import { IconText } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useApplyMealPlan } from "@/features/assistant/api/useFoodPhoto"
import { CARD_FRAME } from "@/features/assistant/components/cardFrame"
import type { MealPlan, MealPlanDay, MealPlanLine } from "@/features/assistant/types"
import { MEALS } from "@/features/nutrition/types"
import { WEEKDAY_LABELS, dayTitle, parseIso, toIso } from "@/features/schedule/utils/weeks"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
const MUTED = "text-[var(--color-text-muted)]"

function dayMonth(iso: string): string {
  const d = parseIso(iso)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

/** "T3 29/12": nhãn dòng ngày, cùng kiểu chữ tắt thứ của màn Lịch. */
function dayLabel(iso: string): string {
  return `${WEEKDAY_LABELS[(parseIso(iso).getDay() + 6) % 7]} ${dayMonth(iso)}`
}

function title(plan: MealPlan): string {
  if (plan.from !== plan.to) return `Thực đơn ${dayMonth(plan.from)} tới ${dayMonth(plan.to)}`
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  if (plan.from === toIso(new Date())) return "Thực đơn hôm nay"
  if (plan.from === toIso(tomorrow)) return "Thực đơn ngày mai"
  return `Thực đơn ${dayTitle(plan.from)}`
}

/**
 * Thẻ thực đơn trợ lý đề xuất (mockup doc/mockup-dinh-duong màn 4, 5, 6; design-dinh-duong-v1 §7.3). Số do code tính
 * lúc đề xuất. Chỉ khi bấm đồng ý mới ghi vào thực đơn, thành món dự kiến chưa tích đã ăn.
 */
export function MealPlanCard({ plan, messageId, threadId }: { plan: MealPlan; messageId: string; threadId: string }) {
  // Thẻ một ngày đang chờ thì mở sẵn; đã thêm hay đã cũ thì gập (mockup màn 5, 6). CardView đặt key theo trạng thái
  // nên bấm đồng ý xong thẻ dựng lại và gập.
  const [open, setOpen] = useState<string | null>(
    plan.status === "PROPOSED" && plan.days.length === 1 ? plan.days[0].date : null,
  )
  const apply = useApplyMealPlan(threadId)
  const updates = plan.days.some((d) => d.removed.length > 0)

  return (
    <div className={cn(CARD_FRAME, "mt-2")}>
      <p className="font-extrabold">{title(plan)}</p>
      <ul className="mt-1.5">
        {plan.days.map((d) => {
          const expanded = open === d.date
          const Chevron = expanded ? ChevronUp : ChevronDown
          return (
            <li key={d.date} className="border-t border-[var(--color-border)]">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : d.date)}
                className={cn("num flex h-11 w-full items-center gap-2 text-sm", FOCUS)}
              >
                <span className="w-20 text-left font-semibold">{dayLabel(d.date)}</span>
                <span className="flex-1 text-right">
                  {formatNumber(d.total.kcal)} <span className={cn("text-xs", MUTED)}>/ {formatNumber(d.target.kcal)} calo</span>
                </span>
                <Chevron aria-hidden className={cn("size-4", MUTED)} />
              </button>
              {expanded && <DayDetail day={d} />}
            </li>
          )
        })}
      </ul>
      {plan.allergyNote && (
        <IconText icon={TriangleAlert} tone="muted" className="mt-2.5 text-meta">
          Bạn có ghi dị ứng, nhớ xem lại thành phần món.
        </IconText>
      )}
      {plan.status === "APPLIED" ? (
        <p className="mt-2.5 flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-accent-tint)] px-2.5 py-2 text-meta font-semibold text-[var(--color-accent)]">
          <Check aria-hidden className="size-3.5" strokeWidth={3} />
          Đã thêm vào thực đơn
          <Link to={`/meals?date=${plan.from}`} className={cn("ml-auto underline", FOCUS)}>
            Xem thực đơn
          </Link>
        </p>
      ) : plan.status === "SUPERSEDED" ? (
        <p className={cn("mt-2.5 rounded-[var(--radius-md)] bg-[var(--color-surface-2)] px-2.5 py-2 text-center text-meta font-semibold", MUTED)}>
          Đã có đề xuất mới
        </p>
      ) : (
        <Button className="mt-2.5 w-full" size="sm" disabled={apply.isPending} onClick={() => apply.mutate(messageId)}>
          {apply.isPending ? "Đang thêm…" : updates ? "Đồng ý, cập nhật thực đơn" : "Đồng ý, thêm vào thực đơn"}
        </Button>
      )}
      {apply.isError && <IconText className="mt-2">{apply.error.message}</IconText>}
    </div>
  )
}

/** Từng bữa của một ngày: món giữ hiện mờ, món bỏ gạch ngang, món thêm có dấu +. Rồi đạm, tinh bột, béo so với mức. */
function DayDetail({ day }: { day: MealPlanDay }) {
  const rows: { line: MealPlanLine; kind: "keep" | "del" | "add" }[] = [
    ...day.kept.map((line) => ({ line, kind: "keep" as const })),
    ...day.removed.map((line) => ({ line, kind: "del" as const })),
    ...day.added.map((line) => ({ line, kind: "add" as const })),
  ]
  const sums = [
    { label: "Đạm", value: day.total.proteinG, target: day.target.proteinG },
    { label: "Tinh bột", value: day.total.carbG, target: day.target.carbG },
    { label: "Béo", value: day.total.fatG, target: day.target.fatG },
  ]
  return (
    <div className="pb-2.5">
      {MEALS.map((m) => {
        const items = rows.filter((r) => r.line.meal === m.value)
        if (items.length === 0) return null
        return (
          <div key={m.value}>
            <p className={cn("mt-2.5 text-xs font-bold", MUTED)}>{m.short}</p>
            <ul>
              {items.map(({ line, kind }, i) => (
                <li
                  key={`${kind}-${line.entryId ?? line.foodId}-${i}`}
                  className={cn("mt-1 flex items-baseline gap-1.5 text-sm", kind !== "add" && MUTED, kind === "del" && "line-through")}
                >
                  <span
                    aria-hidden
                    className={cn("inline-block w-3 flex-none font-extrabold", kind === "add" && "text-[var(--color-success)]", kind === "del" && "text-[var(--color-danger)]")}
                  >
                    {kind === "add" ? "+" : kind === "del" ? "−" : ""}
                  </span>
                  {/* Dấu + và gạch ngang không tới trình đọc màn hình: nói thành chữ. */}
                  {kind !== "keep" && <span className="sr-only">{kind === "add" ? "Thêm " : "Bỏ "}</span>}
                  {line.nameVi}
                  <span className={cn("num ml-auto text-xs whitespace-nowrap", MUTED)}>{formatNumber(line.servings)} phần</span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      <div className="num mt-2.5 flex gap-1.5">
        {sums.map((s) => (
          <div key={s.label} className={cn("flex-1 rounded-[var(--radius-md)] bg-[var(--color-surface-2)] px-2 py-1.5 text-2xs", MUTED)}>
            {s.label}
            <b className="block text-xs whitespace-nowrap text-[var(--color-text)]">
              {formatNumber(s.value)} / {formatNumber(s.target)} g
            </b>
          </div>
        ))}
      </div>
    </div>
  )
}
