import { useState } from "react"
import { TriangleAlert, Video } from "lucide-react"
import { ApiError } from "@/api/client"
import { IconText, Notice } from "@/components/StatusViews"
import { Button, buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/cn"
import { clipSizeProblem, MAX_CLIP_MB, MAX_TOTAL_MB } from "@/features/review/utils/clipLimits"
import { useSubmitClips } from "@/features/assistant/api/useSubmitClips"

const MAX_CLIPS = 3
// <label> bọc ô chọn file: ô thật ẩn (sr-only) nên viền focus vẽ trên nhãn. relative để nhãn là khung định vị
// của ô sr-only: không có thì ô lấy body làm khung, bấm chọn video là trang bị cuộn đi.
const FILE_BUTTON =
  "relative mt-3 w-full gap-2 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-accent)] has-[:disabled]:pointer-events-none has-[:disabled]:opacity-40"

/**
 * Ô đồng ý + chọn video + tiến độ gửi, dùng ở thẻ chấm form và nút "Gửi thêm video". Chọn xong là gửi luôn: không
 * có bước gắn góc cho từng video, analyzer tự nhận. Đồng ý nằm ngay cạnh nút để người tập đọc điều xảy ra với video
 * đúng lúc quyết định.
 */
export function ClipUploader({
  exerciseId,
  threadId,
  parentRequestId,
}: {
  exerciseId: string
  threadId: string
  parentRequestId?: string
}) {
  const submit = useSubmitClips()
  const [optIn, setOptIn] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const quotaExceeded = submit.error instanceof ApiError && submit.error.status === 429
  // Người dùng tự bấm Huỷ: không phải lỗi, không hiện câu nào.
  const cancelled = submit.error instanceof DOMException && submit.error.name === "AbortError"
  const sentPercent = Math.round(submit.progress * 100)

  function pick(list: FileList | null) {
    const files = Array.from(list ?? [])
    if (files.length === 0) return
    // Chặn trước khi gửi: quá cỡ thì máy chủ cắt giữa đường, người dùng chỉ thấy lỗi khó hiểu.
    const size = clipSizeProblem(files.map((f) => f.size))
    const found =
      files.length > MAX_CLIPS
        ? `Chọn tối đa ${MAX_CLIPS} video.`
        : size === "clip"
          ? `Có video quá ${MAX_CLIP_MB} MB. Quay ngắn hơn rồi chọn lại.`
          : size === "total"
            ? `Tổng các video quá ${MAX_TOTAL_MB} MB. Quay ngắn hơn rồi chọn lại.`
            : null
    setProblem(found)
    if (!found) submit.mutate({ exerciseId, threadId, parentRequestId, files })
  }

  if (submit.isPending) {
    return (
      <div className="mt-3">
        <div className="flex items-center gap-2 text-meta">
          <Video className="size-4 shrink-0 text-[var(--color-text-muted)]" aria-hidden />
          <span className="min-w-0 flex-1 truncate">Đang gửi {submit.variables.files.length} video</span>
          <b className="num">{sentPercent}%</b>
        </div>
        <div
          role="progressbar"
          aria-label="Đã gửi"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={sentPercent}
          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-2)]"
        >
          <div
            className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-300"
            style={{ width: `${sentPercent}%` }}
          />
        </div>
        {/* Đủ 100% là máy chủ đã nhận video: Huỷ lúc này không huỷ được lần chấm, chỉ khiến người dùng tưởng đã
            huỷ rồi gửi lại, mất thêm một lượt trong tuần. */}
        <div className="mt-2 text-right">
          <Button variant="ghost" size="sm" onClick={submit.cancel} disabled={submit.progress >= 1}>
            Huỷ
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      <label className="mt-3 flex cursor-pointer items-start gap-2 text-meta leading-snug">
        <Checkbox className="mt-0.5" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} />
        Đồng ý gửi video để chấm. Video bị xoá ngay sau khi chấm.
      </label>
      <label className={buttonVariants({ className: cn(FILE_BUTTON) })}>
        <input
          type="file"
          accept="video/*"
          multiple
          disabled={!optIn}
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files)
            e.target.value = "" // chọn lại đúng các file cũ vẫn phải gọi onChange
          }}
        />
        <Video className="size-4" aria-hidden />
        Chọn video
      </label>
      <p className="num mt-1.5 text-center text-2xs text-[var(--color-text-muted)]">
        Tối đa {MAX_CLIPS} video, mỗi video {MAX_CLIP_MB} MB
      </p>
      {problem && (
        <Notice icon={TriangleAlert} tone="warn" role="alert" className="mt-2">
          {problem}
        </Notice>
      )}
      {quotaExceeded && (
        <IconText tone="warn" className="mt-2">
          Bạn đã dùng hết lượt chấm trong 7 ngày qua. Thử lại vào tuần sau.
        </IconText>
      )}
      {submit.isError && !quotaExceeded && !cancelled && <IconText className="mt-2">{submit.error.message}</IconText>}
    </>
  )
}
