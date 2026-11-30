import { useState } from "react"
import { CircleAlert, Video } from "lucide-react"
import { Notice } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/cn"
import { VerdictChip } from "@/features/review/components/VerdictChip"
import { WrongFeedbackButton } from "@/features/feedback/components/WrongFeedbackButton"
import { checkDetails, checkLabel, isOverallOk, missingViews } from "@/features/review/utils/reviewView"
import type { Review } from "@/features/review/types"
import { ClipUploader } from "@/features/assistant/components/ClipUploader"
import { CARD_FRAME } from "@/features/assistant/components/cardFrame"

/**
 * Thẻ kết quả chấm form (mockup khung 3, dưới). Code dựng toàn bộ từ kết quả analyzer: từng mục kèm số đo, mục thiếu
 * góc ghi "Chưa chấm", video lỗi kèm lý do. Nhận xét của trợ lý nằm ở chữ của tin, bên dưới thẻ.
 * "Gửi thêm video" gắn lần chấm này làm lần trước: analyzer giữ video hợp lệ của nó rồi chấm gộp.
 */
export function FormCheckResultCard({ threadId, review }: { threadId: string; review: Review }) {
  const [more, setMore] = useState(false)
  const graded = review.checks.filter((c) => c.verdict !== "NOT_APPLICABLE")
  const badClips = (review.clips ?? []).filter((c) => !c.valid)
  const validViews = (review.clips ?? []).filter((c) => c.valid).map((c) => c.view)
  const missing = missingViews(review.neededViews ?? [], validViews)
  const canSendMore = !!review.exerciseId && (missing.length > 0 || badClips.length > 0)
  const ok = isOverallOk(review.checks)

  return (
    <div className={CARD_FRAME}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 text-title font-extrabold tracking-[-0.01em]">
          {review.exerciseName ?? "Kết quả chấm form"}
        </div>
        {review.status === "DONE" && graded.length > 0 && (
          <span
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap",
              ok
                ? "bg-[var(--color-success-tint)] text-[var(--color-success)]"
                : "bg-[var(--color-danger-tint)] text-[var(--color-danger)]",
            )}
          >
            {ok ? "Kỹ thuật ổn" : "Có lỗi cần sửa"}
          </span>
        )}
      </div>

      {review.checks.length > 0 && (
        <ul className="mt-1.5">
          {review.checks.map((check) => (
            <li key={check.id} className="border-t border-[var(--color-border)] py-2.5 first:border-t-0">
              <div className="flex items-center gap-2">
                <b className="min-w-0 flex-1 text-sm">{checkLabel(check)}</b>
                <VerdictChip verdict={check.verdict} />
              </div>
              {checkDetails(check).map((line) => (
                <p key={line} className="num mt-1 text-xs leading-normal text-[var(--color-text-muted)]">
                  {line}
                </p>
              ))}
              {check.cueTextVi && <p className="mt-1 text-meta leading-snug">{check.cueTextVi}</p>}
              {/* Bất biến 3: mọi kết luận máy chấm có nút "cái này sai". Mục chưa chấm không có kết luận nào. */}
              {check.verdict !== "NOT_APPLICABLE" && (
                <div className="mt-1">
                  <WrongFeedbackButton source={{ reviewResultId: check.id }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {badClips.map((clip) => (
        <Notice key={clip.index} icon={CircleAlert} tone="warn" className="mt-2.5">
          <b className="font-semibold">Video {clip.index} chưa chấm được:</b> {clip.message}
        </Notice>
      ))}

      {canSendMore &&
        (more ? (
          <ClipUploader exerciseId={review.exerciseId!} threadId={threadId} parentRequestId={review.id} />
        ) : (
          <Button variant="secondary" className="mt-3 w-full gap-2" onClick={() => setMore(true)}>
            <Video className="size-4" aria-hidden />
            {review.status === "REJECTED" ? "Gửi lại video" : "Gửi thêm video"}
          </Button>
        ))}

      {review.status === "DONE" && (
        <p className="mt-3 text-2xs leading-relaxed text-[var(--color-text-muted)]">
          Chấm theo số đo góc khớp và quy chuẩn HLV đặt, có thể sai, không phải đánh giá y tế.
        </p>
      )}
    </div>
  )
}
