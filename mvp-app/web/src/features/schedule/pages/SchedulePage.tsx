import { useState } from "react"
import { CalendarOff, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CloudOff, List } from "lucide-react"
import { Link, useSearchParams } from "react-router"
import { ApiError } from "@/api/client"
import { Button, buttonVariants } from "@/components/ui/button"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusBlock } from "@/components/StatusViews"
import { cn } from "@/lib/cn"
import { DayCard } from "@/features/schedule/components/DayCard"
import { ProgramEndedCard } from "@/features/schedule/components/ProgramEndedCard"
import { ProgressSection } from "@/features/schedule/components/ProgressSection"
import type { ScheduledWorkoutView } from "@/features/schedule/types"
import { useSchedule } from "@/features/schedule/api/useSchedule"
import {
  dayTitle,
  parseIso,
  programMonths,
  toIso,
  toMonth,
  toWeek,
  WEEKDAY_LABELS,
  weekProgress,
  type MonthCell,
} from "@/features/schedule/utils/weeks"

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Màn Lịch (doc/design-ui-m3-v1.md; bố cục mới doc/mockup-giao-dien-moi, duyệt 12-28): dải tuần mở được
 * thành lưới tháng, thẻ ngày bên dưới, khối Tiến bộ cuối màn. Mở app là khối hôm nay, nên việc
 * chính vẫn một chạm là "Bắt đầu buổi tập".
 *
 * Ngày đang chọn nằm ở URL (?ngay=) theo §5.1 concept-frontend: tải lại không mất.
 * Tháng đang xem suy ra từ ngày đang chọn, không có state riêng.
 */
export function SchedulePage() {
  const schedule = useSchedule()
  const [params, setParams] = useSearchParams()
  const [monthOpen, setMonthOpen] = useState(false)

  if (schedule.isLoading) return <MonthSkeleton />

  if (schedule.isError) {
    if (schedule.error instanceof ApiError && schedule.error.status === 404) {
      return (
        <StatusBlock icon={CalendarOff} title="Chưa có chương trình">
          <Link to="/program" className={buttonVariants()}>
            Chọn chương trình
          </Link>
        </StatusBlock>
      )
    }
    return (
      <StatusBlock icon={CloudOff} tone="danger" title="Không tải được lịch" detail={schedule.error.message}>
        <Button variant="secondary" onClick={() => schedule.refetch()}>
          Thử lại
        </Button>
      </StatusBlock>
    )
  }

  const { workouts, restDays } = schedule.data!
  if (workouts.length === 0) {
    return (
      <StatusBlock icon={CalendarOff} title="Lịch chưa có buổi nào">
        <Link to="/program" className={buttonVariants()}>
          Chọn chương trình
        </Link>
      </StatusBlock>
    )
  }

  const todayIso = toIso(new Date())
  const asked = params.get("ngay")
  // Đúng khuôn chưa đủ: "2026-02-30" tràn sang tháng 3 và không có ô nào trong lưới.
  const selected = asked && ISO_DATE.test(asked) && toIso(parseIso(asked)) === asked ? asked : todayIso
  const shown = parseIso(selected)
  const year = shown.getFullYear()
  const month = shown.getMonth()
  const cells = monthOpen ? toMonth(year, month, workouts, restDays) : toWeek(selected, workouts, restDays)
  const cell = cells.find((c) => c.date === selected)!
  const progress = weekProgress(workouts, schedule.data!.startDate)
  // Buổi hôm nay chưa tập vẫn là PLANNED, nên tập xong hoặc qua ngày thì lịch mới hết.
  const ended = workouts.every((w) => w.status !== "PLANNED")

  // Chỉ lật trong các tháng có buổi của chương trình.
  const months = programMonths(workouts)
  const key = year * 12 + month
  const prev = months.filter((m) => m.year * 12 + m.month < key).at(-1)
  const next = months.find((m) => m.year * 12 + m.month > key)

  function select(iso: string) {
    setParams({ ngay: iso }, { replace: true })
  }

  // Lật sang tháng có hôm nay thì chọn hôm nay, tháng khác thì chọn ngày 1.
  function goMonth(m: { year: number; month: number }) {
    const today = new Date()
    select(
      today.getFullYear() === m.year && today.getMonth() === m.month ? todayIso : toIso(new Date(m.year, m.month, 1)),
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="num text-stat leading-tight font-bold tracking-[-0.025em]">
            {progress.weekIndex === null ? "Lịch" : `Tuần ${progress.weekIndex}`}
            <span className="ml-0.5 text-title font-semibold text-[var(--color-text-muted)]">
              {progress.weekIndex === null ? ` ${progress.totalWeeks} tuần` : `/${progress.totalWeeks}`}
            </span>
          </h1>
          {progress.total > 0 && <WeekBar done={progress.done} total={progress.total} />}
        </div>
        {/* Sửa cả chương trình ở màn riêng (doc/design-chuong-trinh-v1.md); sửa một ngày ở thẻ ngày. */}
        <Link
          to="/my-program"
          className={cn(
            "relative flex h-9 flex-none items-center gap-1.5 rounded-full bg-[var(--color-surface)] px-3.5 text-meta font-semibold after:absolute after:-inset-1 hover:bg-[var(--color-surface-2)]",
            SHEET_FOCUS,
          )}
        >
          <List className="size-3.5" aria-hidden />
          Chương trình
        </Link>
      </div>

      {monthOpen && (
        <div className="mt-3.5 flex items-center justify-between">
          <MonthNav label="Tháng trước" disabled={!prev} onClick={() => prev && goMonth(prev)}>
            <ChevronLeft className="size-4.5" aria-hidden />
          </MonthNav>
          <h2 className="num text-base font-bold">
            Tháng {month + 1}, {year}
          </h2>
          <MonthNav label="Tháng sau" disabled={!next} onClick={() => next && goMonth(next)}>
            <ChevronRight className="size-4.5" aria-hidden />
          </MonthNav>
        </div>
      )}

      <div className="mt-4 grid grid-cols-7 text-center text-2xs text-[var(--color-text-muted)]">
        {WEEKDAY_LABELS.map((d) => (
          <span key={d} className={d === "CN" ? "text-[var(--color-danger)]" : undefined}>
            {d}
          </span>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-7 gap-y-1">
        {cells.map((c) => (
          <DayButton key={c.date} cell={c} selected={c.date === selected} onSelect={() => select(c.date)} />
        ))}
      </div>
      <div className="mt-1.5 flex justify-end">
        <button
          type="button"
          aria-expanded={monthOpen}
          onClick={() => setMonthOpen(!monthOpen)}
          className={cn("relative flex items-center gap-1 text-meta font-semibold after:absolute after:-inset-2", SHEET_FOCUS)}
        >
          {monthOpen ? "Thu gọn" : "Cả tháng"}
          {monthOpen ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
        </button>
      </div>

      {ended && <ProgramEndedCard workouts={workouts} />}
      {/* Hết lịch rồi thì thẻ của ngày trống chỉ nhắc lại điều thẻ trên vừa nói. */}
      {(!ended || cell.workout) && <DayCard cell={cell} workouts={workouts} />}
      <ProgressSection workouts={workouts} />
    </div>
  )
}

/** Buổi của tuần này thành từng vạch, vạch đậm là buổi đã tập: thay kiểu "Tuần 3 / 8 · 1/3 buổi". */
function WeekBar({ done, total }: { done: number; total: number }) {
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div aria-hidden className="flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn("h-1 w-5 rounded-full", i < done ? "bg-[var(--color-accent)]" : "bg-[var(--color-surface-2)]")}
          />
        ))}
      </div>
      <span className="num text-xs text-[var(--color-text-muted)]">
        {done}/{total} buổi tuần này
      </span>
    </div>
  )
}

const STATUS_WORD: Record<ScheduledWorkoutView["status"], string> = {
  DONE: "đã tập",
  PLANNED: "sắp tới",
  MISSED: "bỏ lỡ",
  SKIPPED: "bỏ lỡ",
}

function DayButton({ cell, selected, onSelect }: { cell: MonthCell; selected: boolean; onSelect: () => void }) {
  const status = cell.workout?.status
  const todayToGo = cell.isToday && status === "PLANNED"
  const label = [dayTitle(cell.date), cell.isToday && "hôm nay", status && STATUS_WORD[status]].filter(Boolean).join(", ")
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "relative grid h-12 place-items-center rounded-[var(--radius-md)]",
        // Ngày đang chọn: vạch dưới số, không tô nền, để màu của ô vẫn nói trạng thái buổi.
        selected && "after:absolute after:bottom-0 after:left-1/2 after:h-[3px] after:w-4.5 after:-translate-x-1/2 after:rounded-sm after:bg-[var(--color-text)]",
        SHEET_FOCUS,
      )}
    >
      <span
        className={cn(
          "num grid size-9 place-items-center rounded-full text-title",
          !cell.inMonth && "opacity-35",
          todayToGo && "bg-[var(--color-accent)] font-extrabold text-[var(--color-accent-fg)]",
          !todayToGo && status === "DONE" && "bg-[var(--color-success-tint)] font-bold text-[var(--color-success)]",
          !todayToGo && status === "PLANNED" && "shadow-[inset_0_0_0_1.5px_var(--color-accent)]",
          (status === "MISSED" || status === "SKIPPED") &&
            "text-[var(--color-danger)] shadow-[inset_0_0_0_1.5px_var(--color-danger)]",
          cell.isToday && !status && "font-extrabold text-[var(--color-accent)]",
        )}
      >
        {Number(cell.date.slice(8))}
      </span>
    </button>
  )
}

function MonthNav({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        // Nút 32px trông gọn, vùng bấm nới ra 44px bằng after.
        "relative grid size-8 place-items-center rounded-full bg-[var(--color-surface)] after:absolute after:-inset-1.5 text-[var(--color-text-muted)] hover:text-[var(--color-text)] disabled:opacity-30",
        SHEET_FOCUS,
      )}
    >
      {children}
    </button>
  )
}

/** §5.3 — skeleton đúng hình đầu màn, dải tuần và khối hôm nay, không phải spinner giữa màn. */
function MonthSkeleton() {
  return (
    <div role="status" aria-label="Đang tải">
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-36 rounded" />
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>
      <div className="mt-8 grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="mx-auto size-9 rounded-full" />
        ))}
      </div>
      <Skeleton className="-mx-5 mt-10 h-[380px] rounded-none" />
    </div>
  )
}
