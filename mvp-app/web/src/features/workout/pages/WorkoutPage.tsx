import { Link, useParams, useSearchParams } from "react-router"
import { ChevronLeft, ChevronRight, CircleCheckBig, CloudOff, SearchX } from "lucide-react"
import { ApiError } from "@/api/client"
import { SegmentBar, type Segment } from "@/features/workout/components/SegmentBar"
import { Button, buttonVariants } from "@/components/ui/button"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { cn } from "@/lib/cn"
import { StatusBlock } from "@/components/StatusViews"
import { Skeleton } from "@/components/ui/skeleton"
import { FlowScreen } from "@/components/UserShell"
import { useSchedule } from "@/features/schedule/api/useSchedule"
import { ExerciseLogger } from "@/features/workout/components/ExerciseLogger"
import { useWorkoutSession } from "@/features/workout/api/useWorkoutSession"
import { takenForSwap } from "@/features/workout/utils/exerciseLogger"

/**
 * Màn 5 concept-frontend-v1.md — buổi tập, log từng set.
 *
 * Design cho xem MỘT bài mỗi lần ("Bài 1 / 4" cộng thanh chia đốt) thay vì đổ
 * cả buổi ra một trang: giữa buổi, thứ duy nhất cần thấy là bài đang tập.
 *
 * Bài đang xem nằm ở URL (?bai=) theo §5.1 — khoá màn hình giữa buổi rồi mở
 * lại vẫn đúng bài.
 */
export function WorkoutPage() {
  const { scheduledWorkoutId } = useParams<{ scheduledWorkoutId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const schedule = useSchedule()
  const session = useWorkoutSession(scheduledWorkoutId!)

  const workout = schedule.data?.workouts.find((w) => w.id === scheduledWorkoutId)

  if (schedule.isLoading || session.isLoading) {
    return <WorkoutSkeleton />
  }
  if (session.isError && session.error instanceof ApiError && session.error.status === 409) {
    // Ngày đã tập xong (mở lại từ lịch sử trình duyệt): xem lại ở màn Lịch, không tạo buổi mới.
    return (
      <StatusBlock icon={CircleCheckBig} tone="success" title="Buổi này đã tập xong">
        <Link
          to={workout ? `/schedule?ngay=${workout.scheduledOn}` : "/schedule"}
          className={buttonVariants({ variant: "secondary" })}
        >
          Xem lại ở Lịch
        </Link>
      </StatusBlock>
    )
  }
  if (session.isError) {
    return (
      <StatusBlock icon={CloudOff} tone="danger" title="Không mở được buổi tập" detail={session.error.message}>
        <Button variant="secondary" onClick={() => session.refetch()}>
          Thử lại
        </Button>
      </StatusBlock>
    )
  }
  if (!workout) {
    return (
      <StatusBlock icon={SearchX} tone="danger" title="Không tìm thấy buổi tập">
        <Link to="/schedule" className={buttonVariants({ variant: "secondary" })}>
          Về lịch
        </Link>
      </StatusBlock>
    )
  }

  const sets = session.data!.sets
  const exercises = workout.exercises
  const index = clamp(Number(searchParams.get("bai") ?? 0), 0, exercises.length - 1)
  const exercise = exercises[index]
  const next = exercises[index + 1]

  function goTo(i: number) {
    setSearchParams({ bai: String(i) })
  }

  return (
    <FlowScreen>
      <div className="flex justify-between text-meta text-[var(--color-text-muted)]">
        <span>Buổi {workout.label ?? ""}</span>
        <span className="num">
          Bài {index + 1} / {exercises.length}
        </span>
      </div>
      <SegmentBar
        className="mt-2.5"
        segments={exercises.map((ex, i): Segment => {
          const logged = sets.filter((s) => s.exerciseId === ex.exerciseId).length
          if (logged >= ex.targetSets) return "done"
          return i === index ? "current" : "todo"
        })}
      />

      <ExerciseLogger
        key={exercise.id}
        exercise={exercise}
        scheduledWorkoutId={scheduledWorkoutId!}
        sessionId={session.data!.id}
        loggedSets={sets.filter((s) => s.exerciseId === exercise.exerciseId)}
        taken={takenForSwap(exercise, workout, schedule.data!.workouts)}
      />

      <div className="flex-1" />

      <div className="mt-6 flex items-center gap-3">
        {index > 0 && (
          <button
            type="button"
            aria-label="Bài trước"
            onClick={() => goTo(index - 1)}
            className={cn(
              "grid size-11 flex-none place-items-center rounded-[var(--radius-md)] bg-[var(--color-surface)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
              SHEET_FOCUS,
            )}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
        )}
        {next ? (
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            className={cn(
              "num flex min-h-11 min-w-0 flex-1 items-center gap-0.5 rounded-[var(--radius-sm)] text-left text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
              SHEET_FOCUS,
            )}
          >
            <span className="truncate">
              Tiếp: {next.exerciseName} {next.targetSets}×{next.targetReps}
            </span>
            <ChevronRight className="size-3.5 flex-none" aria-hidden />
          </button>
        ) : (
          <span className="flex-1" />
        )}
        <Link
          to={`/workout/${scheduledWorkoutId}/finish`}
          className={cn(
            "flex min-h-11 items-center rounded-[var(--radius-sm)] text-meta font-semibold text-[var(--color-accent)]",
            SHEET_FOCUS,
          )}
        >
          Kết buổi
        </Link>
      </div>
    </FlowScreen>
  )
}

/** Cùng khung với màn buổi tập: dòng buổi + thanh đốt, tên bài, số tải lớn, các dòng set, hàng điều hướng. */
function WorkoutSkeleton() {
  return (
    <FlowScreen>
      <div role="status" aria-label="Đang tải" className="flex flex-1 flex-col">
        <div className="flex justify-between">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-16" />
        </div>
        <Skeleton className="mt-2.5 h-1.5 w-full" />
        <Skeleton className="mt-5 h-7 w-56" />
        <Skeleton className="mt-4 h-14 w-full" />
        <Skeleton className="mt-3 h-20 w-48" />
        <div className="mt-6 flex flex-col gap-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-72 w-full rounded-[var(--radius-lg)]" />
          <Skeleton className="h-14 w-full" />
        </div>
        <div className="flex-1" />
        <div className="mt-6 flex items-center justify-between gap-3">
          <Skeleton className="size-11" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-16" />
        </div>
      </div>
    </FlowScreen>
  )
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  return Math.min(Math.max(value, min), max)
}
