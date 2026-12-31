import { useState, type ReactNode } from "react"
import { BedDouble, CalendarMinus, Minus, Pencil } from "lucide-react"
import { Link } from "react-router"
import { ExerciseImage } from "@/components/ExerciseImage"
import { HeroTag } from "@/components/HeroTag"
import { LoadDeltaBadge } from "@/components/LoadDeltaBadge"
import { MuscleMap } from "@/components/MuscleMap"
import { WrongFeedbackButton } from "@/features/feedback/components/WrongFeedbackButton"
import { Button, buttonVariants } from "@/components/ui/button"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { IconCircle, IconText } from "@/components/StatusViews"
import { skipText } from "@/features/workout/utils/exerciseLogger"
import { cn } from "@/lib/cn"
import { formatKg, formatNumber } from "@/lib/format"
import { heatLevels, primaryLabels, sessionLevels, setsPerPart, topLabels } from "@/lib/muscleMap"
import { summarizeSession } from "@/features/schedule/utils/sessionSummary"
import type { ScheduledExerciseView, ScheduledWorkoutView } from "@/features/schedule/types"
import { useSessionOfDay, useSessionsOfDays } from "@/features/schedule/api/useSchedule"
import { dayTitle, doneInLastDays, nextPlannedAfter, parseIso, type MonthCell } from "@/features/schedule/utils/weeks"
import { formatTarget } from "@/features/schedule/utils/programDays"
import { StretchBlock } from "@/features/stretch/components/StretchBlock"
import { Target } from "./Target"
import { WorkoutEditSheet } from "./WorkoutEditor"

const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]

/**
 * Thẻ dưới lưới tháng: nội dung đổi theo trạng thái ngày đang chọn
 * (doc/design-ui-m3-v1.md §2). Mở app ra là thẻ hôm nay, nên việc chính vẫn
 * chỉ một chạm là "Bắt đầu buổi tập".
 */
export function DayCard({
  cell,
  workouts,
}: {
  cell: MonthCell
  workouts: ScheduledWorkoutView[]

}) {
  const workout = cell.workout
  if (!workout) return <NoWorkoutCard cell={cell} workouts={workouts} />

  const status = workout.status
  if (status === "DONE") return <DoneCard cell={cell} workout={workout} />
  if (status === "MISSED" || status === "SKIPPED") {
    return (
      <CardShell cell={cell} workout={workout} pill={<Pill tone="danger">Bỏ lỡ</Pill>}>
        <PlanList workout={workout} />
        {/* Buổi bỏ lỡ vẫn tập được (backend không chặn) — người ta hay tập bù hôm sau. */}
        <Link
          to={`/workout/${workout.id}`}
          className={buttonVariants({ variant: "secondary", className: "mt-3.5 w-full" })}
        >
          Tập bù buổi này
        </Link>
      </CardShell>
    )
  }
  if (cell.isToday) return <TodayCard cell={cell} workout={workout} />
  return (
    <CardShell cell={cell} workout={workout} pill={<Pill tone="muted">Sắp tới</Pill>}>
      <PlanList workout={workout} />
      <Decisions workout={workout} />
      <EditLink workout={workout} />
    </CardShell>
  )
}

/**
 * Hôm nay có buổi: khối nền đậm tô nhóm cơ của buổi, nút bắt đầu, rồi danh sách bài có ảnh
 * (doc/mockup-giao-dien-moi, duyệt 12-28). Mở app là thấy ngay hôm nay tập phần nào.
 */
function TodayCard({ cell, workout }: { cell: MonthCell; workout: ScheduledWorkoutView }) {
  const session = useSessionOfDay(workout.id)
  // Lịch đã nói sẵn buổi này có đang dở không: khỏi hiện "Bắt đầu" rồi mới đổi thành "Tiếp tục" khi buổi tải xong.
  const inProgress = session.data ? session.data.status === "IN_PROGRESS" : workout.inProgress
  const sets = workout.exercises.reduce((n, ex) => n + ex.targetSets, 0)
  return (
    <>
      <Hero cell={cell} title={`Buổi ${workout.label ?? ""}`}>
        <div className="mt-4">
          <MuscleMap
            levels={sessionLevels(workout.exercises)}
            palette="session"
            labels={primaryLabels(workout.exercises)}
            height={180}
          />
        </div>
        <Link to={`/workout/${workout.id}`} className={HERO_BUTTON}>
          {inProgress ? "Tiếp tục buổi tập" : "Bắt đầu buổi tập"}
        </Link>
      </Hero>
      <section aria-labelledby="bai-hom-nay">
        <div className="mt-7 mb-1 flex items-baseline justify-between">
          <h3 id="bai-hom-nay" className="text-title-lg font-bold">
            Bài hôm nay
          </h3>
          <span className="num flex gap-3 text-meta text-[var(--color-text-muted)]">
            <span>
              <b className="font-bold text-[var(--color-text)]">{workout.exercises.length}</b> bài
            </span>
            <span>
              <b className="font-bold text-[var(--color-text)]">{sets}</b> set
            </span>
          </span>
        </div>
        <div>
          {workout.exercises.map((ex) => (
            <ExerciseRow key={ex.id} exercise={ex} />
          ))}
        </div>
      </section>
      {/* Đang tập dở thì không sửa buổi: set đã log đang bám vào danh sách bài hiện tại. */}
      {!inProgress && <EditLink workout={workout} />}
    </>
  )
}

/**
 * Hôm nay nghỉ: hình tô đậm dần theo số set mỗi nhóm cơ trong 7 ngày qua, để thấy tuần này đã tập phần
 * nào. Đếm set đã log của các buổi đã tập, không ước lượng.
 */
function RestHero({
  cell,
  next,
  workouts,
}: {
  cell: MonthCell
  next: ScheduledWorkoutView | null
  workouts: ScheduledWorkoutView[]
}) {
  // Lấy theo lịch rộng hơn rồi lọc theo giờ tập thật: buổi lỡ tuần trước mà hôm qua mới tập bù vẫn được tính,
  // và khớp với "7 ngày qua" của mục Tiến bộ (máy chủ tính theo giờ thật).
  // ponytail: buổi tập bù trễ hơn một tuần so với lịch thì không tính; nới số ngày nếu người tập hay bù muộn.
  const recent = doneInLastDays(workouts, 14)
  const sessions = useSessionsOfDays(recent.map((w) => w.id))
  const loading = sessions.some((s) => s.isLoading)
  // Một buổi tải lỗi thì không vẽ: thiếu buổi đó là số set sai mà không ai biết.
  const failed = sessions.some((s) => s.isError)
  // Từ 0 giờ của 6 ngày trước: 7 ngày tính cả hôm nay. Lấy từ ngày của thẻ chứ không gọi Date.now() lúc vẽ.
  const since = parseIso(cell.date).getTime() - 6 * 86_400_000
  const done = recent.flatMap((w, i) => {
    const session = sessions[i]?.data
    if (!session || Date.parse(session.startedAt) < since) return []
    const logged = session.sets.filter((s) => !s.skipped)
    // Theo bài chứ không theo dòng lịch: bài lặp hai lần trong buổi không bị đếm set hai lần.
    const groups = new Map(w.exercises.map((ex) => [ex.exerciseId, ex.muscleGroups]))
    return [...groups].map(([id, muscleGroups]) => ({
      muscleGroups,
      sets: logged.filter((s) => s.exerciseId === id).length,
    }))
  })
  const sets = setsPerPart(done.filter((d) => d.sets > 0))
  return (
    <Hero cell={cell} title={cell.isRestDay ? "Ngày nghỉ" : "Không có buổi"}>
      {loading ? (
        <span role="status" aria-label="Đang tải" className="mt-4 block">
          <Skeleton className="h-[180px] opacity-20" />
        </span>
      ) : (
        !failed &&
        Object.keys(sets).length > 0 && (
        <>
          <div className="mt-2.5 text-xs text-[var(--hero-muted)]">Set 7 ngày qua</div>
          <div className="mt-4">
            <MuscleMap levels={heatLevels(sets)} palette="heat" labels={topLabels(sets)} height={180} />
          </div>
        </>
        )
      )}
      {next && (
        <div className="num mt-3.5 text-sm">
          Buổi tới:{" "}
          <b>
            Buổi {next.label ?? ""}, {dayTitle(next.scheduledOn).toLowerCase()}
          </b>
        </div>
      )}
    </Hero>
  )
}

function ExerciseRow({ exercise: ex }: { exercise: ScheduledExerciseView }) {
  return (
    <div className="flex gap-3 border-t border-[var(--color-border)] py-3 first:border-t-0">
      <ExerciseImage slug={ex.exerciseSlug} version={ex.imageVersion} alt="" variant="thumb" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-title font-semibold">{ex.exerciseName}</span>
          {ex.targetLoadKg !== null && (
            <span className="num text-title font-bold whitespace-nowrap">{formatKg(ex.targetLoadKg)}</span>
          )}
        </div>
        <div className="num mt-0.5 text-meta text-[var(--color-text-muted)]">{formatTarget(ex)}</div>
        {ex.loadDecision && (
          <div className="mt-1.5 text-xs leading-snug text-[var(--color-text-muted)]">
            <LoadDeltaBadge decision={ex.loadDecision} /> {ex.loadDecision.messageVi}
            <div className="mt-1">
              <WrongFeedbackButton source={{ loadDecisionId: ex.loadDecision.id }} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Hero({ cell, title, children }: { cell: MonthCell; title: string; children: ReactNode }) {
  return (
    <section
      aria-label={`Hôm nay, ${dayTitle(cell.date)}`}
      className="hero-glow -mx-5 mt-5.5 px-5 pt-5.5 pb-5 text-[var(--hero-fg)]"
    >
      <div className="flex items-center gap-2.5">
        <HeroTag>Hôm nay</HeroTag>
        <span className="num text-meta font-semibold">{dayTitle(cell.date)}</span>
      </div>
      <h2 className="mt-1.5 text-display leading-[1.15] font-bold tracking-[-0.025em]">{title}</h2>
      {children}
    </section>
  )
}

/** Nút trên nền đậm: viền focus theo màu chữ của khối, vì màu nhấn ở giao diện Đen trắng trùng màu nền khối. */
const HERO_BUTTON =
  "mt-4.5 flex min-h-[52px] w-full items-center justify-center rounded-[var(--radius-btn)] bg-[var(--hero-btn-bg)] text-base font-bold text-[var(--hero-btn-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--hero-fg)]"

function DoneCard({ cell, workout }: { cell: MonthCell; workout: ScheduledWorkoutView }) {
  const session = useSessionOfDay(workout.id)
  let body: ReactNode
  if (session.isLoading) {
    // Khung của thẻ đã tập: lưới 3 số rồi các dòng bài.
    body = (
      <div role="status" aria-label="Đang tải">
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
        <Skeleton className="mt-3 h-12 w-full" />
        <Skeleton className="mt-2 h-12 w-full" />
      </div>
    )
  } else if (session.isError) {
    body = (
      <div className="mt-3 space-y-2">
        <IconText>Không tải được buổi này: {session.error.message}</IconText>
        <Button variant="secondary" size="sm" onClick={() => session.refetch()}>
          Thử lại
        </Button>
      </div>
    )
  } else if (!session.data) {
    body = (
      <IconText icon={Minus} tone="muted" className="mt-3">
        Không có dữ liệu set của buổi này.
      </IconText>
    )
  } else {
    const summary = summarizeSession(session.data, workout.exercises)
    body = (
      <>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Stat value={summary.minutes === null ? "—" : String(summary.minutes)} label="phút" />
          <Stat value={formatNumber(summary.totalKg)} label="kg tổng tạ" />
          <Stat value={session.data.sessionRpe === null ? "—" : String(session.data.sessionRpe)} label="RPE buổi" />
        </div>
        <div className="mt-1">
          {summary.rows.map(({ exercise, sets, loads }) => (
            <div key={exercise.id} className="border-t border-[var(--color-border)] py-2.5 first:border-t-0">
              <div className="flex justify-between gap-2 text-sm">
                <span>{exercise.exerciseName}</span>
                <span className="num text-[var(--color-text-muted)]">{loads.map((l) => formatKg(l)).join(" → ")}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
                <span className="num mr-auto text-2xs text-[var(--color-text-muted)]">
                  Mục tiêu {exercise.targetSets}×{exercise.targetReps}
                </span>
                {sets.length === 0 && (
                  <IconText icon={Minus} tone="muted" className="text-2xs">
                    Không tập
                  </IconText>
                )}
                {sets.map((s) =>
                  s.skipped ? (
                    <span
                      key={s.setIndex}
                      className="rounded-[var(--radius-sm)] bg-[var(--color-surface-2)] px-1.5 py-1 text-2xs text-[var(--color-text-muted)]"
                    >
                      {skipText(s.skipReason)}
                    </span>
                  ) : (
                    <span
                      key={s.setIndex}
                      title={s.loadKg === null ? undefined : formatKg(s.loadKg)}
                      className={cn(
                        "num grid h-6.5 min-w-7 place-items-center rounded-[var(--radius-sm)] px-1.5 text-meta font-bold",
                        s.short
                          ? "bg-[var(--color-warn-tint)] text-[var(--color-warn)]"
                          : "bg-[var(--color-success-tint)] text-[var(--color-success)]",
                      )}
                    >
                      {s.reps ?? "—"}
                    </span>
                  ),
                )}
              </div>
            </div>
          ))}
        </div>
      </>
    )
  }
  return (
    <CardShell cell={cell} workout={workout} pill={<Pill tone="success">Đã tập</Pill>}>
      {body}
      <Decisions workout={workout} />
    </CardShell>
  )
}

function NoWorkoutCard({ cell, workouts }: { cell: MonthCell; workouts: ScheduledWorkoutView[] }) {
  const dates = workouts.map((w) => w.scheduledOn).sort()
  const inProgram = cell.date >= dates[0] && cell.date <= dates[dates.length - 1]
  const next = inProgram ? nextPlannedAfter(workouts, cell.date) : null
  if (cell.isToday && inProgram) {
    return (
      <>
        <RestHero cell={cell} next={next} workouts={workouts} />
        <StretchBlock date={cell.date} />
      </>
    )
  }
  return (
    <div className="mt-3.5 flex flex-col items-center rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 text-center text-sm leading-relaxed text-[var(--color-text-muted)]">
      <IconCircle
        icon={inProgram && cell.isRestDay ? BedDouble : CalendarMinus}
        className="size-12 [&>svg]:size-5.5"
      />
      <div className="mt-2.5 text-title font-semibold text-[var(--color-text)]">
        {!inProgram ? "Ngoài thời gian chương trình" : cell.isRestDay ? "Ngày nghỉ" : "Không có buổi"}
      </div>
      <div className="num">{dayTitle(cell.date)}</div>
      {next && (
        <div className="num mt-2">
          Buổi tới:{" "}
          <b className="font-semibold text-[var(--color-text)]">
            Buổi {next.label ?? ""}, {WEEKDAY_SHORT[parseIso(next.scheduledOn).getDay()]}{" "}
            {dayTitle(next.scheduledOn).split(" ").pop()}
          </b>
        </div>
      )}
    </div>
  )
}

function CardShell({
  cell,
  workout,
  pill,
  children,
}: {
  cell: MonthCell
  workout: ScheduledWorkoutView

  pill: ReactNode
  children: ReactNode
}) {
  return (
    <section
      aria-label={dayTitle(cell.date)}
      className="mt-3.5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="num text-meta font-semibold text-[var(--color-text-muted)]">{dayTitle(cell.date)}</span>
        {pill}
      </div>
      <div className="mt-0.5 text-lg leading-7 font-extrabold">Buổi {workout.label ?? ""}</div>
      {children}
    </section>
  )
}

function Pill({ tone, children }: { tone: "accent" | "success" | "danger" | "muted"; children: ReactNode }) {
  const tones = {
    accent: "bg-[var(--color-accent-tint)] text-[var(--color-accent)]",
    success: "bg-[var(--color-success-tint)] text-[var(--color-success)]",
    danger: "bg-[var(--color-danger-tint)] text-[var(--color-danger)]",
    muted: "bg-[var(--color-surface-2)] text-[var(--color-text-muted)]",
  }
  return <span className={cn("rounded-full px-2 py-0.5 text-2xs font-bold whitespace-nowrap", tones[tone])}>{children}</span>
}

function PlanList({ workout }: { workout: ScheduledWorkoutView }) {
  return (
    <div className="mt-2">
      {workout.exercises.map((ex) => (
        <div
          key={ex.id}
          className="flex justify-between gap-2 border-t border-[var(--color-border)] py-2 text-sm first:border-t-0"
        >
          <span>{ex.exerciseName}</span>
          <Target ex={ex} />
        </div>
      ))}
    </div>
  )
}

/** Lý do đổi tải hiện NGAY TRONG THẺ ngày (§4 màn 4), kèm nút "cái này sai" cho mỗi quyết định. */
function Decisions({ workout }: { workout: ScheduledWorkoutView }) {
  const decisions = workout.exercises.filter((ex) => ex.loadDecision)
  if (decisions.length === 0) return null
  return (
    <div className="mt-2.5 space-y-2">
      {decisions.map((ex) => (
        <div key={ex.id} className="flex gap-2">
          <LoadDeltaBadge decision={ex.loadDecision!} />
          <div className="min-w-0">
            <p className="text-xs leading-snug text-[var(--color-text-muted)]">
              {ex.exerciseName}: {ex.loadDecision!.messageVi}
            </p>
            <div className="mt-1">
              <WrongFeedbackButton source={{ loadDecisionId: ex.loadDecision!.id }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

function EditLink({ workout }: { workout: ScheduledWorkoutView }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-[var(--radius-md)] text-meta font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
          SHEET_FOCUS,
        )}
      >
        <Pencil className="size-3.5" aria-hidden />
        Sửa buổi này
      </button>
      <WorkoutEditSheet workout={workout} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[var(--radius-md)] bg-[var(--color-bg)] px-2.5 py-2">
      <div className="num text-lg font-bold">{value}</div>
      <div className="text-2xs text-[var(--color-text-muted)]">{label}</div>
    </div>
  )
}

