import { useState } from "react"
import { SquarePen, Trash2 } from "lucide-react"
import { IconText } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/cn"
import { formatDayMonth } from "@/lib/format"
import { useDeleteThread, useThreads } from "@/features/assistant/api/useThreads"

const FOCUS = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)]"

/**
 * Danh sách cuộc trò chuyện lưu trên máy chủ (mockup khung 4, 5). Xoá là xoá hẳn nên hỏi lại ngay tại dòng đó;
 * góp ý "cái này sai" đã gửi vẫn giữ (V23 chép lại câu hỏi và câu trả lời).
 */
export function ThreadList({
  currentId,
  onOpen,
  onNew,
}: {
  currentId: string | null
  onOpen: (id: string) => void
  onNew: () => void
}) {
  const threads = useThreads()
  const remove = useDeleteThread()
  const [confirming, setConfirming] = useState<string | null>(null)
  const list = threads.data?.pages.flat()

  return (
    <div className="flex min-h-0 flex-col overflow-y-auto px-4 pt-1 pb-6">
      <h2 className="mb-2.5 text-title font-bold">Các cuộc trò chuyện</h2>
      <Button className="mb-2.5 justify-start gap-2" onClick={onNew}>
        <SquarePen className="size-4" aria-hidden />
        Cuộc trò chuyện mới
      </Button>
      {threads.isLoading && (
        <div className="flex flex-col gap-1" role="status" aria-label="Đang lấy danh sách">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      )}
      {threads.isError && <IconText>{threads.error.message}</IconText>}
      {list?.length === 0 && (
        <p className="text-meta text-[var(--color-text-muted)]">Chưa có cuộc trò chuyện nào.</p>
      )}
      <ul className="flex flex-col gap-1">
        {list?.map((t) =>
          confirming === t.id ? (
            <li key={t.id} className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-3.5">
              <p className="font-bold">Xoá cuộc trò chuyện này?</p>
              <p className="mt-1 text-meta text-[var(--color-text-muted)]">
                Câu hỏi và câu trả lời bị xoá hẳn, không khôi phục được. Góp ý bạn đã gửi được giữ để cải thiện trợ
                lý.
              </p>
              {remove.isError && <IconText className="mt-2">{remove.error.message}</IconText>}
              <div className="mt-3 flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => setConfirming(null)}>
                  Huỷ
                </Button>
                <Button
                  className="flex-1 bg-[var(--color-danger)] text-white"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(t.id, { onSuccess: () => setConfirming(null) })}
                >
                  Xoá
                </Button>
              </div>
            </li>
          ) : (
            <li
              key={t.id}
              aria-current={t.id === currentId ? "true" : undefined}
              className={cn(
                "flex items-center rounded-[var(--radius-md)]",
                t.id === currentId && "bg-[var(--color-surface-2)]",
              )}
            >
              <button
                type="button"
                onClick={() => onOpen(t.id)}
                className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-md)] py-2.5 pl-2 text-left", FOCUS)}
              >
                <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                <small className="num text-xs text-[var(--color-text-muted)]">{formatDayMonth(t.updatedAt)}</small>
              </button>
              <button
                type="button"
                aria-label={`Xoá ${t.title}`}
                onClick={() => {
                  remove.reset()
                  setConfirming(t.id)
                }}
                className={cn(
                  "grid size-11 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-text-muted)] hover:text-[var(--color-danger)]",
                  FOCUS,
                )}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ),
        )}
      </ul>
      {threads.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1"
          disabled={threads.isFetchingNextPage}
          onClick={() => void threads.fetchNextPage()}
        >
          Xem cuộc cũ hơn
        </Button>
      )}
    </div>
  )
}
