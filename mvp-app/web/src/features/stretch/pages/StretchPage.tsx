import { useEffect, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { ChevronDown, CloudOff, X } from "lucide-react"
import { cn } from "@/lib/cn"
import { exerciseImageUrl } from "@/lib/exerciseImage"
import { StatusBlock } from "@/components/StatusViews"
import { FlowScreen } from "@/components/UserShell"
import { Button } from "@/components/ui/button"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useMarkStretchDone, useStretchDay } from "@/features/stretch/api/useStretches"
import type { Stretch } from "@/features/stretch/types"
import { clockAt, formatClock, isLastSecond } from "@/features/stretch/utils/stretch"

const SIDE = { left: "Bên trái", right: "Bên phải" }

/**
 * Màn giãn cơ (doc/design-gian-co-ngay-nghi-v1.md): một bài mỗi lần, đồng hồ đếm ngược do code chạy. Bài đang làm nằm
 * ở URL (?bai=) như màn buổi tập, khoá màn hình rồi mở lại vẫn đúng bài.
 */
export function StretchPage() {
  const { date } = useParams<{ date: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const day = useStretchDay(date!)
  const markDone = useMarkStretchDone(date!)

  if (day.isLoading) return <StretchSkeleton />
  if (day.isError || !day.data?.items.length) {
    return (
      <StatusBlock icon={CloudOff} tone="danger" title="Không mở được bài giãn cơ">
        <Button variant="secondary" onClick={() => day.refetch()}>
          Thử lại
        </Button>
      </StatusBlock>
    )
  }

  const items = day.data.items
  const index = Math.min(Math.max(Number(searchParams.get("bai")) || 0, 0), items.length - 1)

  // Hết giờ hay bấm Bài sau đều tính bài này xong. replace: nút lùi của trình duyệt về thẳng Lịch, không lùi qua từng bài.
  function finish() {
    markDone.mutate(items[index].slug)
    if (index + 1 < items.length) setSearchParams({ bai: String(index + 1) }, { replace: true })
    else navigate("/schedule", { replace: true })
  }

  return (
    <FlowScreen>
      <div className="flex items-center justify-between">
        <Link
          to="/schedule"
          aria-label="Về Lịch"
          className={cn(
            "grid size-10 flex-none place-items-center rounded-full bg-[var(--color-surface)] text-[var(--color-text)]",
            SHEET_FOCUS,
          )}
        >
          <X className="size-5" aria-hidden />
        </Link>
        <span className="num text-sm font-bold">
          Bài {index + 1}/{items.length}
        </span>
        <span className="size-10" aria-hidden />
      </div>
      {/* Như mockup: bài xong màu chữ, bài đang làm tô nửa vạch. Không dùng SegmentBar của buổi tập (xong là màu xanh). */}
      <div className="mt-3.5 flex gap-1" aria-hidden>
        {items.map((s, i) => (
          <span
            key={s.slug}
            className={cn(
              "h-1 flex-1 rounded-full bg-[var(--color-surface-2)]",
              i === index
                ? "bg-[linear-gradient(90deg,var(--color-text)_50%,var(--color-surface-2)_50%)]"
                : s.done && "bg-[var(--color-text)]",
            )}
          />
        ))}
      </div>
      {/* key: sang bài mới thì đồng hồ, tạm dừng, mục Cách làm về lại từ đầu. */}
      <Player key={index} stretch={items[index]} isLast={index === items.length - 1} onFinish={finish} />
    </FlowScreen>
  )
}

function Player({ stretch, isLast, onFinish }: { stretch: Stretch; isLast: boolean; onFinish: () => void }) {
  const [elapsed, setElapsed] = useState(0)
  const [paused, setPaused] = useState(false)
  const clock = clockAt(stretch, elapsed)

  // Mỗi giây hẹn một lần; giây cuối thì gọi xong bài ngay trong hẹn giờ, không qua state, nên chỉ gọi đúng một lần.
  useEffect(() => {
    if (paused) return
    const timer = setTimeout(() => {
      if (isLastSecond(stretch, elapsed)) onFinish()
      else setElapsed(elapsed + 1)
    }, 1000)
    return () => clearTimeout(timer)
  }, [paused, elapsed, stretch, onFinish])

  return (
    <>
      {/* Ảnh động vuông phóng hết khổ như mockup; không có ảnh động thì dùng ảnh tĩnh. */}
      <img
        src={exerciseImageUrl(stretch.slug, "animated", stretch.imageVersion ?? undefined)}
        alt=""
        onError={(e) => {
          e.currentTarget.src = exerciseImageUrl(stretch.slug, "still", stretch.imageVersion ?? undefined)
        }}
        className="mt-[18px] aspect-square w-full rounded-[var(--radius-lg)] bg-white object-contain"
      />
      <h1 className="mt-4 text-[24px] leading-[1.2] font-extrabold tracking-[-0.02em]">{stretch.name}</h1>
      {clock.side && (
        <div className="mt-1 text-[15px] font-semibold text-[var(--color-text-muted)]">{SIDE[clock.side]}</div>
      )}
      <div className="num mt-3.5 text-load leading-none font-extrabold tracking-[-0.03em]" role="timer">
        {formatClock(clock.left)}
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-2)]">
        {/* key theo bên: sang bên phải thì thanh về 0 ngay, không chạy lùi. */}
        <div
          key={clock.side ?? "one"}
          className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-1000 ease-linear"
          style={{ width: `${((stretch.holdSeconds - clock.left) / stretch.holdSeconds) * 100}%` }}
        />
      </div>
      {stretch.steps.length > 0 && (
        <details className="group mt-4">
          <summary
            className={cn(
              "flex w-fit cursor-pointer list-none items-center gap-1 rounded-[var(--radius-sm)] text-sm font-bold",
              SHEET_FOCUS,
            )}
          >
            Cách làm
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-[var(--color-text-muted)]">
            {stretch.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </details>
      )}
      <div className="flex-1" />
      <div className="flex gap-2.5 pt-[18px]">
        {/* Tạm dừng chỉ có viền trên nền trang, như mockup. */}
        <Button variant="secondary" className="flex-1 bg-[var(--color-bg)]" onClick={() => setPaused((p) => !p)}>
          {paused ? "Tiếp tục" : "Tạm dừng"}
        </Button>
        <Button className="flex-1" onClick={onFinish}>
          {isLast ? "Xong" : "Bài sau"}
        </Button>
      </div>
    </>
  )
}

function StretchSkeleton() {
  return (
    <FlowScreen>
      <div className="flex items-center justify-between">
        <Skeleton className="size-10 rounded-full" />
        <Skeleton className="h-4 w-16" />
        <span className="size-10" />
      </div>
      <Skeleton className="mt-3.5 h-1 w-full" />
      <Skeleton className="mt-[18px] aspect-square w-full rounded-[var(--radius-lg)]" />
      <Skeleton className="mt-5 h-7 w-56" />
      <Skeleton className="mt-4 h-16 w-28" />
    </FlowScreen>
  )
}
