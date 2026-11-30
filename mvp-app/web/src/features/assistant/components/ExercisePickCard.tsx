import { ChevronRight } from "lucide-react"
import { IconText } from "@/components/StatusViews"
import { cn } from "@/lib/cn"
import { usePick } from "@/features/assistant/api/useThreads"
import type { ExercisePick } from "@/features/assistant/types"

/** Thẻ chọn bài muốn chấm (mockup khung 1): chỉ bài admin đã cài cách chấm, bấm là mở thẻ chấm form. */
export function ExercisePickCard({ threadId, picks }: { threadId: string; picks: ExercisePick[] }) {
  const pick = usePick(threadId)
  return (
    <div className="mt-2.5 flex flex-col gap-2">
      {picks.map((p) => (
        <button
          key={p.id}
          type="button"
          disabled={pick.isPending}
          onClick={() => pick.mutate(p.id)}
          className={cn(
            "flex items-center gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-left text-sm font-bold hover:bg-[var(--color-surface-2)] disabled:opacity-60",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]",
          )}
        >
          <span className="min-w-0 flex-1">{p.nameEn}</span>
          <ChevronRight className="size-4 shrink-0 text-[var(--color-text-muted)]" aria-hidden />
        </button>
      ))}
      {pick.isError && <IconText>{pick.error.message}</IconText>}
    </div>
  )
}
