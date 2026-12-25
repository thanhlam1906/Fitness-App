import { Link } from "react-router"
import { IconText } from "@/components/StatusViews"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/cn"
import { useContinueProgram } from "@/features/schedule/api/useEditSchedule"
import type { ScheduledWorkoutView } from "@/features/schedule/types"

const SMALL = "h-9 grow px-1 text-meta"
const OTHER = cn(buttonVariants({ variant: "secondary", size: "sm" }), SMALL)

/** Lịch đã hết: tập tiếp lịch này, chọn lịch khác hay tự thiết kế (doc/mockup-het-lich, người dùng duyệt 12-25). */
export function ProgramEndedCard({ workouts }: { workouts: ScheduledWorkoutView[] }) {
  const continuing = useContinueProgram()
  const done = workouts.filter((w) => w.status === "DONE").length
  return (
    <section className="mt-3.5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 pt-3 pb-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="text-title font-bold">Lịch tập đã kết thúc</h2>
        <span className="num text-meta text-[var(--color-text-muted)]">
          đã tập {done}/{workouts.length} buổi
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button size="sm" className={SMALL} disabled={continuing.isPending} onClick={() => continuing.mutate()}>
          {continuing.isPending ? "Đang xếp lịch…" : "Tập tiếp 4 tuần"}
        </Button>
        <Link to="/program" className={OTHER}>
          Chọn lịch khác
        </Link>
        <Link to="/my-schedule" className={OTHER}>
          Tự thiết kế
        </Link>
      </div>
      {continuing.isError && <IconText className="mt-2.5">Chưa xếp được lịch: {continuing.error.message}</IconText>}
    </section>
  )
}
