import { ChevronRight } from "lucide-react"
import { Link } from "react-router"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/cn"
import { formatDayMonthShort, formatNumber } from "@/lib/format"
import { useProgress } from "@/features/profile/api/useProfile"
import type { ScheduledWorkoutView } from "@/features/schedule/types"
import { fullWeekStreak } from "@/features/schedule/utils/weeks"

const WEEKS = 8
const CW = 318
const CH = 80

/**
 * Khối Tiến bộ cuối màn Lịch (doc/mockup-giao-dien-moi, duyệt 12-28): trang Tiến bộ nằm sâu trong Cài đặt nên
 * người tập ít thấy. Tổng tạ lấy từ ProgressService (backend tính), chuỗi tuần và số buổi đếm từ lịch.
 * Chưa tập buổi nào thì không hiện: ba số 0 chỉ làm nản.
 */
export function ProgressSection({ workouts }: { workouts: ScheduledWorkoutView[] }) {
  const progress = useProgress(WEEKS)
  const done = workouts.filter((w) => w.status === "DONE").length
  if (done === 0) return null
  const weekly = progress.data?.weekly ?? []
  const last = weekly.at(-1)?.tonnageKg

  return (
    <section aria-labelledby="tien-bo" className="mt-7">
      <div className="flex items-baseline justify-between">
        <h2 id="tien-bo" className="text-title-lg font-bold">
          Tiến bộ
        </h2>
        <Link
          to="/settings/progress"
          className={cn("relative flex items-center gap-0.5 text-meta font-semibold after:absolute after:-inset-2", SHEET_FOCUS)}
        >
          Xem thêm
          <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <div className="mt-2.5 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4">
        <div className="grid grid-cols-3 gap-2">
          <Stat value={last == null ? null : formatNumber(Math.round(last))} unit="kg" label="7 ngày qua" loading={progress.isLoading} />
          <Stat value={String(fullWeekStreak(workouts))} unit="tuần" label="liền tập đủ buổi" />
          <Stat value={String(done)} label="buổi đã tập" />
        </div>
        {progress.isLoading ? (
          <span role="status" aria-label="Đang tải" className="block">
            <Skeleton className="mt-4.5 h-[112px]" />
          </span>
        ) : (
          weekly.some((w) => w.tonnageKg > 0) && <TonnageLine weekly={weekly} />
        )}
      </div>
    </section>
  )
}

function Stat({ value, unit, label, loading = false }: { value: string | null; unit?: string; label: string; loading?: boolean }) {
  return (
    <div>
      {loading ? (
        <span role="status" aria-label="Đang tải" className="block">
          <Skeleton className="h-[22px] w-16" />
        </span>
      ) : (
        <div className="num text-stat leading-none font-extrabold tracking-[-0.02em]">
          {value ?? "—"}
          {unit && value != null && <span className="ml-0.5 text-meta font-semibold">{unit}</span>}
        </div>
      )}
      <div className="mt-1 text-xs leading-snug text-[var(--color-text-muted)]">{label}</div>
    </div>
  )
}

/** Đường tổng tạ từng tuần cuộn 7 ngày, cũ trước. Trục dưới không về 0 để thấy rõ đi lên hay đi xuống. */
function TonnageLine({ weekly }: { weekly: { from: string; tonnageKg: number }[] }) {
  const values = weekly.map((w) => w.tonnageKg)
  const hi = Math.max(...values)
  const min = Math.min(...values)
  const lo = min - (hi - min) * 0.15
  const step = CW / Math.max(1, values.length - 1)
  const pts = values.map((v, i) => [i * step, hi === min ? CH / 2 : CH - ((v - lo) / (hi - lo)) * CH] as const)
  const [lx, ly] = pts[pts.length - 1]
  return (
    <div className="mt-4.5">
      <div className="text-meta text-[var(--color-text-muted)]">Tổng tạ mỗi tuần, kg</div>
      <svg
        viewBox={`0 -4 ${CW} ${CH + 8}`}
        role="img"
        aria-label={`Tổng tạ ${WEEKS} tuần, 7 ngày qua ${formatNumber(Math.round(values[values.length - 1]))} kg`}
        className="mt-2.5 block h-auto w-full overflow-visible"
      >
        <line x1={0} y1={CH} x2={CW} y2={CH} className="stroke-[var(--color-border)]" />
        <polyline
          points={pts.map((p) => p.join(",")).join(" ")}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          className="stroke-[var(--color-text)]"
        />
        <circle cx={lx} cy={ly} r={4} className="fill-[var(--color-text)]" />
        {/* Vùng rê chuột rộng hơn chấm: rê vào tuần nào thì hiện tổng tạ tuần đó. */}
        {pts.map(([x, y], i) => (
          <circle key={weekly[i].from} cx={x} cy={y} r={12} fill="transparent">
            <title>{`Tuần từ ${formatDayMonthShort(weekly[i].from)}: ${formatNumber(Math.round(values[i]))} kg`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-2xs text-[var(--color-text-muted)]">
        <span>{WEEKS} tuần trước</span>
        <span>7 ngày qua</span>
      </div>
    </div>
  )
}
