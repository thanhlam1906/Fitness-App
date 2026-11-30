import { TriangleAlert } from "lucide-react"
import { IconCircle, IconText } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { Review } from "@/features/review/types"
import { useLiveReview, useReviewComment } from "@/features/assistant/api/useThreads"
import { CARD_FRAME } from "@/features/assistant/components/cardFrame"

/**
 * Lần chấm chưa có tin nhận xét (mockup khung 3, trên). Poll tới khi analyzer xong, rồi nhờ máy chủ tạo tin nhận xét
 * và tải lại cuộc trò chuyện: tin đó thay chỗ thẻ này.
 */
export function PendingReviewCard({ threadId, review }: { threadId: string; review: Review }) {
  const live = useLiveReview(review)
  const current = live.data
  const comment = useReviewComment(threadId, review.id, current.status === "DONE" || current.status === "REJECTED")

  if (current.status === "FAILED") {
    return (
      <div className={`${CARD_FRAME} flex items-center gap-3`}>
        <IconCircle icon={TriangleAlert} tone="danger" className="size-10 [&>svg]:size-5" />
        <div className="min-w-0">
          {current.kind === "DETECT" ? (
            // Máy không chấm gì ở lần nhận bài: nói đúng việc hỏng và cách đi tiếp.
            <>
              <b className="block text-title">Chưa xem được video</b>
              <p className="mt-0.5 text-meta text-[var(--color-text-muted)]">Bạn gõ tên bài muốn chấm, ví dụ "push-up".</p>
            </>
          ) : (
            <>
              <b className="block text-title">Chấm không thành công</b>
              {current.error && <p className="mt-0.5 text-meta text-[var(--color-text-muted)]">{current.error}</p>}
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={CARD_FRAME}>
      {/* Lần nhận bài chưa có bài: máy đang xem video là bài gì (design-nhan-bai-video-v1). */}
      <div className="text-title font-extrabold tracking-[-0.01em]">
        {current.kind === "DETECT" ? "Video của bạn" : (current.exerciseName ?? "Chấm form")}
      </div>
      {comment.isError ? (
        <>
          <IconText className="mt-2">{comment.error.message}</IconText>
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => void comment.refetch()}>
            Thử lại
          </Button>
        </>
      ) : (
        // Chờ bằng hình, không bằng chữ: vạch quét như thẻ đang phân tích cũ, kèm vệt chỗ kết quả sắp hiện.
        <div role="status" aria-label={current.kind === "DETECT" ? "Đang xem video" : "Đang chấm"}>
          <div className="relative mt-2.5 h-24 overflow-hidden rounded-[var(--radius-md)] bg-[var(--color-surface-2)]">
            <span
              aria-hidden
              className="absolute inset-x-0 h-[30%] animate-[status-scan_1.6s_ease-in-out_infinite] bg-gradient-to-b from-transparent via-[var(--color-accent-tint)] to-transparent motion-reduce:hidden"
            />
          </div>
          <div className="mt-2.5 flex gap-2">
            <Skeleton className="h-3 w-[55%]" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <p className="mt-2 text-meta text-[var(--color-text-muted)]">
            Không cần đợi ở đây, lát quay lại là thấy kết quả.
          </p>
        </div>
      )}
    </div>
  )
}
