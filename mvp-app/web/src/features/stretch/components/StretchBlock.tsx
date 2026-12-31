import { Link } from "react-router"
import { Check } from "lucide-react"
import { cn } from "@/lib/cn"
import { exerciseImageUrl } from "@/lib/exerciseImage"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useStretchDay } from "@/features/stretch/api/useStretches"
import { actionLabel, holdLabel, minutesLabel, startIndex } from "@/features/stretch/utils/stretch"

/** Khối giãn cơ dưới khối Ngày nghỉ của màn Lịch (doc/design-gian-co-ngay-nghi-v1.md, mockup gian-co.html). */
export function StretchBlock({ date }: { date: string }) {
  const day = useStretchDay(date)
  if (day.isLoading) return <StretchBlockSkeleton />
  // Khối thêm vào cho ngày nghỉ, không phải việc chính của màn: tải hỏng thì thôi không hiện.
  const items = day.data?.items ?? []
  if (items.length === 0) return null

  const allDone = items.every((s) => s.done)
  return (
    <section aria-label="Giãn cơ" className="mt-[18px]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-extrabold">Giãn cơ</h2>
          <div className="mt-0.5 text-meta text-[var(--color-text-muted)]">{minutesLabel(items)}</div>
        </div>
        <Link
          to={`/stretch/${date}?bai=${startIndex(items)}`}
          className={cn(
            buttonVariants({ variant: allDone ? "secondary" : "primary" }),
            // Nút gọn cùng hàng tiêu đề, người dùng chọn 12-30; Làm lại là việc phụ nên không tô.
            "min-h-0 h-9 flex-none px-4 text-sm",
            allDone && "bg-[var(--color-bg)]",
          )}
        >
          {actionLabel(items)}
        </Link>
      </div>
      <ul className="mt-2">
        {items.map((s) => (
          <li key={s.slug} className="flex items-center gap-3 border-t border-[var(--color-border)] py-2.5 first:border-t-0">
            {/* Ảnh tư thế nằm, quỳ rộng ngang: khung 64×48 hiện trọn hình trên nền trắng, không cắt. */}
            <img
              src={exerciseImageUrl(s.slug, "still", s.imageVersion ?? undefined)}
              alt=""
              loading="lazy"
              className="h-12 w-16 flex-none rounded-[var(--radius-md)] bg-white object-contain"
            />
            <div className="min-w-0 flex-1">
              <div className="text-title font-semibold">{s.name}</div>
              <div className="num mt-0.5 text-meta text-[var(--color-text-muted)]">{holdLabel(s)}</div>
            </div>
            {s.done && (
              <span className="grid size-6 flex-none place-items-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-fg)]">
                <Check className="size-3.5" strokeWidth={4} aria-label="Đã giãn" />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function StretchBlockSkeleton() {
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Skeleton className="h-6 w-24" />
          <Skeleton className="mt-1.5 h-4 w-32" />
        </div>
        <Skeleton className="h-9 w-24 rounded-[var(--radius-btn)]" />
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="h-12 w-16 flex-none" />
          <div className="flex-1">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-1.5 h-3.5 w-24" />
          </div>
        </div>
      ))}
    </div>
  )
}
