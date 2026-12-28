import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router"
import { CloudOff, SearchX } from "lucide-react"
import { BodyMap } from "@/features/workout/components/BodyMap"
import { Button } from "@/components/ui/button"
import { IconText, StatusBlock } from "@/components/StatusViews"
import { Skeleton } from "@/components/ui/skeleton"
import { FlowScreen } from "@/components/UserShell"
import { MuscleMap } from "@/components/MuscleMap"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { primaryLabels, sessionLevels } from "@/lib/muscleMap"
import { useSchedule, useSessionOfDay } from "@/features/schedule/api/useSchedule"
import { HeroTag } from "@/components/HeroTag"
import { byDate, dayTitle } from "@/features/schedule/utils/weeks"
import { finishHighlight } from "@/features/workout/utils/finishHighlight"
import type { SetLogResponse } from "@/features/workout/types"
import { useFinishSession, useWorkoutSession } from "@/features/workout/api/useWorkoutSession"

const RPE_CHOICES = [4, 5, 6, 7, 8, 9, 10]

const SEVERITIES = [
  { value: 1, label: "1 nhẹ" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5 nặng" },
]
const SEVERE = 5

/**
 * Màn 6 concept-frontend-v1.md — kết buổi: tóm tắt, rồi báo đau (chọn vùng và
 * mức độ). Báo đau là tín hiệu ưu tiên CAO NHẤT của engine điều chỉnh.
 *
 * "RPE hỏi mềm, bỏ qua được": không chọn gì vẫn kết buổi được, backend lưu
 * NULL chứ không phải 0. Thang 4–10 theo design — dưới 4 thì set đó không phải
 * set làm việc, và RPE từng set vẫn ghi riêng ở màn 5.
 */
export function FinishSessionPage() {
  const { scheduledWorkoutId } = useParams<{ scheduledWorkoutId: string }>()
  const navigate = useNavigate()
  const schedule = useSchedule()
  const session = useWorkoutSession(scheduledWorkoutId!)
  const finish = useFinishSession(session.data?.id)

  const [bodyAreas, setBodyAreas] = useState<string[]>([])
  const [severity, setSeverity] = useState(2)
  const [sessionRpe, setSessionRpe] = useState<number | null>(null)

  const workouts = schedule.data?.workouts ?? []
  const workout = workouts.find((w) => w.id === scheduledWorkoutId)
  const done = workouts.filter((w) => w.status === "DONE" && w.id !== scheduledWorkoutId)
  // Lần gần nhất tập buổi cùng tên, để so tổng tạ.
  const previous = workout ? done.filter((w) => w.label === workout.label && w.scheduledOn <= workout.scheduledOn).sort(byDate).at(-1) : undefined
  const previousSession = useSessionOfDay(previous?.id ?? null)

  if (schedule.isLoading || session.isLoading) {
    return <FinishSkeleton />
  }
  if (session.isError || !workout) {
    return (
      <StatusBlock
        icon={session.isError ? CloudOff : SearchX}
        tone="danger"
        title={session.isError ? "Không tải được buổi tập" : "Không tìm thấy buổi tập"}
        detail={session.isError ? session.error.message : undefined}
      >
        <Button variant="secondary" onClick={() => navigate("/schedule")}>
          Về lịch
        </Button>
      </StatusBlock>
    )
  }

  const sets = session.data!.sets
  const stats = summarise(sets, workout.exercises)
  const previousKg =
    previous && previousSession.data ? summarise(previousSession.data.sets, previous.exercises).volumeKg : null
  const highlight = finishHighlight(sets, workout.exercises, stats.volumeKg, workout.label, previousKg)

  return (
    <FlowScreen>
      {/* Khối đầu nền đậm tràn mép (doc/mockup-giao-dien-moi, duyệt 12-28): nhóm cơ vừa tập và một số nổi bật. */}
      <section className="-mx-5 -mt-8 bg-[var(--hero-bg)] px-5 pt-6.5 pb-5.5 text-[var(--hero-fg)]">
        <div className="flex items-center gap-2.5">
          <HeroTag>Buổi thứ {done.length + 1}</HeroTag>
          <span className="num text-meta text-[var(--hero-muted)]">{dayTitle(workout.scheduledOn)}</span>
        </div>
        <h1 className="mt-2.5 text-display-sm leading-[1.15] font-bold tracking-[-0.025em]">
          Xong buổi {workout.label ?? ""}
        </h1>
        <div className="mt-4">
          <MuscleMap
            levels={sessionLevels(workout.exercises)}
            palette="session"
            labels={primaryLabels(workout.exercises)}
            height={160}
          />
        </div>
        {highlight && (
          <div className="mt-4">
            <div className="text-sm font-semibold text-[var(--hero-muted)]">{highlight.title}</div>
            <div className="flex items-end gap-2">
              <CountUp to={highlight.kg} />
              <span className="pb-2 text-lg font-bold">kg</span>
            </div>
            {highlight.up && (
              <div className="pop-in num mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--hero-btn-bg)] px-3 py-1.5 text-sm font-bold text-[var(--hero-btn-fg)]">
                <span aria-hidden className="text-[var(--hero-up)]">
                  ▲
                </span>
                <span className="sr-only">Tăng</span>
                {highlight.up}
              </div>
            )}
          </div>
        )}
      </section>

      <div className={cn("mt-3.5 grid gap-1.5", highlight?.isVolume ? "grid-cols-3" : "grid-cols-4")}>
        <Stat value={`${stats.loggedSets}`} label="set đã ghi" />
        {!highlight?.isVolume && <Stat value={formatNumber(stats.volumeKg)} label="kg tổng tạ" />}
        <Stat value={`${stats.doneExercises}/${workout.exercises.length}`} label="bài xong" />
        <Stat value={elapsed(session.data!.startedAt)} label="thời gian" />
      </div>

      <div className="mt-6">
        <div className="text-title-lg font-bold">
          Buổi này nặng cỡ nào? <span className="font-normal text-[var(--color-text-muted)]">(tuỳ chọn)</span>
        </div>
        <div className="mt-1 text-xs text-[var(--color-text-muted)]">
          4 là nhẹ nhàng, 10 là không thêm được rep nào.
        </div>
        <div className="mt-3 flex gap-1.5">
          {RPE_CHOICES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={sessionRpe === value}
              onClick={() => setSessionRpe(sessionRpe === value ? null : value)}
              className={cn(
                "num flex-1 rounded-[var(--radius-md)] py-3 text-center",
                sessionRpe === value
                  ? "bg-[var(--color-accent)] text-title font-bold text-[var(--color-accent-fg)]"
                  : "bg-[var(--color-surface)] text-sm text-[var(--color-text-muted)]",
              )}
            >
              {value}
            </button>
          ))}
        </div>
        {sessionRpe != null && (
          <p className="mt-2.5 text-xs text-[var(--color-text-muted)]">RPE trung bình các set đã ghi: {stats.avgRpe ?? "—"}</p>
        )}
      </div>

      <div className="mt-6">
        <div className="text-title-lg font-bold">Có đau ở đâu không?</div>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          Không đau thì bỏ qua. Báo đau sẽ giảm tạ, không phải chẩn đoán y tế.
        </p>
        <div className="mt-3">
          <BodyMap
            value={bodyAreas}
            onChange={(area) =>
              setBodyAreas(bodyAreas.includes(area) ? bodyAreas.filter((a) => a !== area) : [...bodyAreas, area])
            }
          />
        </div>

        {bodyAreas.length > 0 && (
          <div className="mt-3.5 flex items-center gap-2.5">
            <span className="text-meta text-[var(--color-text-muted)]">Mức độ</span>
            <div className="flex flex-1 gap-1.5">
              {SEVERITIES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={severity === s.value}
                  onClick={() => setSeverity(s.value)}
                  className={cn(
                    "num flex-1 rounded-lg py-2.5 text-meta",
                    severity === s.value
                      ? "border border-[var(--color-danger)] bg-[var(--color-danger-tint)] font-semibold text-[var(--color-danger)]"
                      : "bg-[var(--color-surface)] text-[var(--color-text-muted)]",
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Câu cố định, không chặn: người tập tự quyết có tập tiếp hay không (người dùng chốt 11-18). */}
        {bodyAreas.length > 0 && severity === SEVERE && (
          <p role="status" className="mt-2.5 text-xs text-[var(--color-danger)]">
            Đau nhói hoặc kéo dài vài ngày thì nên nghỉ và hỏi bác sĩ.
          </p>
        )}
      </div>

      {finish.isError && (
        <IconText className="mt-3">{finish.error.message}</IconText>
      )}

      <div className="flex-1" />
      <Button
        className="mt-6 w-full"
        disabled={finish.isPending}
        onClick={() =>
          finish.mutate(
            {
              painReports: bodyAreas.map((bodyArea) => ({ bodyArea, severity, note: "" })),
              sessionRpe,
            },
            { onSuccess: () => navigate("/schedule") },
          )
        }
      >
        {finish.isPending ? "Đang lưu…" : "Lưu và về lịch"}
      </Button>
    </FlowScreen>
  )
}

/** Cùng khung với màn kết buổi: khối đầu, hàng 4 số, hai khối hỏi RPE và đau, nút cuối. */
function FinishSkeleton() {
  return (
    <FlowScreen>
      <div role="status" aria-label="Đang tải" className="flex flex-1 flex-col">
        <Skeleton className="-mx-5 -mt-8 h-[420px] rounded-none" />
        <div className="mt-3.5 grid grid-cols-4 gap-1.5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
        <Skeleton className="mt-6 h-5 w-44" />
        <Skeleton className="mt-3 h-11 w-full" />
        <Skeleton className="mt-6 h-5 w-40" />
        <Skeleton className="mt-3 h-56 w-full" />
        <div className="flex-1" />
        <Skeleton className="mt-6 h-12 w-full" />
      </div>
    </FlowScreen>
  )
}

/** Buổi chưa kết thúc nên finishedAt còn null — đếm từ lúc bắt đầu tới bây giờ. */
function elapsed(startedAt: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 60000))
  return minutes < 60 ? `${minutes}′` : `${Math.floor(minutes / 60)}h${minutes % 60}`
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[var(--radius-md)] bg-[var(--color-surface)] p-2.5">
      <div className="num text-lg leading-none font-bold tracking-[-0.02em]">{value}</div>
      <div className="mt-1 text-2xs text-[var(--color-text-muted)]">{label}</div>
    </div>
  )
}

/** Số nổi bật đếm từ 0 lên trong 0,9 giây lúc mở màn. Máy bật giảm chuyển động thì hiện số luôn. */
function CountUp({ to }: { to: number }) {
  const [shown, setShown] = useState(() => (matchMedia("(prefers-reduced-motion: reduce)").matches ? to : 0))
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const k = Math.min(1, (now - start) / 900)
      setShown(k === 1 ? to : to * (1 - (1 - k) ** 3))
      if (k < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [to])
  const decimals = Number.isInteger(to) ? 0 : 1
  return (
    <span className="num text-big leading-none font-bold tracking-[-0.04em] text-[var(--hero-num)]">
      <span aria-hidden>{formatNumber(shown === to ? to : +shown.toFixed(decimals), 2)}</span>
      <span className="sr-only">{formatNumber(to, 2)}</span>
    </span>
  )
}

function summarise(sets: SetLogResponse[], exercises: { exerciseId: string; targetSets: number }[]) {
  const logged = sets.filter((s) => !s.skipped)
  const rpes = sets.map((s) => s.rpe).filter((r): r is number => r != null)
  return {
    loggedSets: logged.length,
    // Không làm tròn: 5 × 42,5 phải hiện 212,5 như trang Tiến bộ, không phải 213.
    volumeKg: logged.reduce((sum, s) => sum + (s.reps ?? 0) * (s.loadKg ?? 0), 0),
    doneExercises: exercises.filter(
      (ex) => sets.filter((s) => s.exerciseId === ex.exerciseId).length >= ex.targetSets,
    ).length,
    avgRpe:
      rpes.length === 0 ? null : Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10,
  }
}
