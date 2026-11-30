import { isOverallOk, missingViews } from "@/features/review/utils/reviewView"
import type { Review } from "@/features/review/types"

/**
 * Những gì thẻ kết quả chấm form cần quyết, dùng chung web và mobile (mobile import qua alias @/).
 * - graded: mục có kết luận; mục NOT_APPLICABLE là góc chưa có video hợp lệ, không có kết luận nên không có nút góp ý.
 * - canSendMore: còn góc thiếu hoặc có video lỗi thì cho gửi thêm, gắn lần chấm này làm lần trước.
 */
export function resultView(review: Review) {
  const clips = review.clips ?? []
  const graded = review.checks.filter((c) => c.verdict !== "NOT_APPLICABLE")
  const badClips = clips.filter((c) => !c.valid)
  const missing = missingViews(review.neededViews ?? [], clips.filter((c) => c.valid).map((c) => c.view))
  return {
    graded,
    badClips,
    missing,
    canSendMore: !!review.exerciseId && (missing.length > 0 || badClips.length > 0),
    /** null khi chưa có mục nào có kết luận: không hiện nhãn chung. */
    overall: review.status === "DONE" && graded.length > 0 ? (isOverallOk(review.checks) ? "ok" : "fix") : null,
    sendMoreLabel: review.status === "REJECTED" ? "Gửi lại video" : "Gửi thêm video",
  }
}
