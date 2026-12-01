import { useState, type RefObject } from "react"
import { ArrowRight, Image as ImageIcon, Paperclip, TriangleAlert, Video, X } from "lucide-react"
import { ApiError } from "@/api/client"
import { IconText, Notice } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/cn"
import type { Review } from "@/features/review/types"
import { clipSizeProblem, MAX_CLIP_MB, MAX_TOTAL_MB } from "@/features/review/utils/clipLimits"
import { useSendPhoto } from "@/features/assistant/api/useFoodPhoto"
import { useSubmitClips } from "@/features/assistant/api/useSubmitClips"
import { getCurrentThread, setCurrentThread } from "@/features/assistant/utils/currentThread"
import { newThreadId } from "@/features/assistant/utils/newThreadId"
import { videoTarget } from "@/features/assistant/utils/videoTarget"
import type { Message } from "@/features/assistant/types"

const MAX_CLIPS = 3
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
const MB = 1024 * 1024
/** Cùng giới hạn với backend (FoodPhotoService.MAX_BYTES). */
const MAX_PHOTO_MB = 8
const isImage = (f: File) => f.type.startsWith("image/")

/**
 * Ô nhập của trợ lý có nút đính kèm video (mockup doc/mockup-nhan-bai-video khung 1). Có video thì gửi video kèm chữ
 * gõ, bài chọn theo thẻ chấm form gần nhất (videoTarget); không có bài thì máy chỉ nhận bài. Không có video thì hỏi
 * trợ lý như thường. Bấm gửi là đồng ý gửi video, không còn ô đồng ý riêng.
 * Cùng nút nhận một ảnh món ăn (design-thuc-don-v1 §8.1); ảnh và video không gửi chung một lần.
 */
export function Composer({
  currentId,
  messages,
  pendingReviews,
  asking,
  ready,
  onAsk,
  fileRef,
}: {
  currentId: string | null
  messages: Message[]
  pendingReviews: Review[]
  asking: boolean
  /** Cuộc đang mở đã tải xong: chưa xong thì chưa biết bài đang mở, gửi video lúc đó thành nhận bài oan. */
  ready: boolean
  onAsk: (question: string) => void
  /** Ô chọn file: nút "Gửi thêm video" trên thẻ kết quả mở đúng ô này. */
  fileRef: RefObject<HTMLInputElement | null>
}) {
  const submit = useSubmitClips()
  const photo = useSendPhoto()
  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const quotaExceeded = submit.error instanceof ApiError && submit.error.status === 429
  // Người dùng tự bấm Huỷ: không phải lỗi, không hiện câu nào.
  const cancelled = submit.error instanceof DOMException && submit.error.name === "AbortError"
  const sentPercent = Math.round(submit.progress * 100)
  const busy = asking || submit.isPending || photo.isPending
  const canSend = !busy && (files.length > 0 ? ready : text.trim().length > 0)

  function add(list: FileList | null) {
    // Nút "Gửi thêm video" trên thẻ vẫn mở được ô chọn lúc đang gửi: thêm lúc đó sẽ bị xoá cùng lô đang gửi.
    if (busy) return
    const merged = [...files, ...Array.from(list ?? [])]
    if (merged.length === files.length) return
    const images = merged.filter(isImage)
    // Chặn trước khi gửi: quá cỡ thì máy chủ cắt giữa đường, người dùng chỉ thấy lỗi khó hiểu.
    const size = clipSizeProblem(merged.filter((f) => !isImage(f)).map((f) => f.size))
    const found =
      images.length > 0 && images.length < merged.length
        ? "Gửi ảnh hoặc video, không gửi cùng lúc."
        : images.length > 1
          ? "Mỗi lần gửi một ảnh."
          : images.some((f) => f.size > MAX_PHOTO_MB * MB)
            ? `Ảnh tối đa ${MAX_PHOTO_MB} MB. Chọn ảnh nhỏ hơn.`
            : merged.length > MAX_CLIPS
        ? `Chọn tối đa ${MAX_CLIPS} video.`
        : size === "clip"
          ? `Có video quá ${MAX_CLIP_MB} MB. Quay ngắn hơn rồi chọn lại.`
          : size === "total"
            ? `Tổng các video quá ${MAX_TOTAL_MB} MB. Quay ngắn hơn rồi chọn lại.`
            : null
    setProblem(found)
    if (!found) setFiles(merged)
  }

  function send() {
    if (!canSend) return
    const note = text.trim()
    if (files.length === 0) {
      setText("")
      onAsk(note)
      return
    }
    // Cuộc mới chưa có id: tự sinh, máy chủ tạo cuộc trò chuyện với đúng id này.
    const threadId = currentId ?? newThreadId()
    const done = () => {
      setFiles([])
      setText("")
      // Người tập đã mở cuộc khác lúc đang gửi thì không kéo họ về.
      if (getCurrentThread() === currentId) setCurrentThread(threadId)
    }
    if (isImage(files[0])) {
      photo.mutate({ threadId, note, image: files[0] }, { onSuccess: done })
      return
    }
    const target = videoTarget(messages, pendingReviews)
    submit.mutate(
      { ...target, threadId, note, files },
      {
        onSuccess: done,
      },
    )
  }

  return (
    <div className="mt-3">
      <div className="rounded-[22px] border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5 focus-within:border-[var(--color-accent)]">
        {submit.isPending ? (
          <div className="px-2 pt-1 pb-2">
            <div className="flex items-center gap-2 text-meta">
              <Video className="size-4 shrink-0 text-[var(--color-text-muted)]" aria-hidden />
              <span className="min-w-0 flex-1 truncate">Đang gửi {submit.variables.files.length} video</span>
              <b className="num">{sentPercent}%</b>
              {/* Đủ 100% là máy chủ đã nhận video: Huỷ lúc này không huỷ được, chỉ khiến người dùng tưởng đã huỷ. */}
              <Button variant="ghost" size="sm" onClick={submit.cancel} disabled={submit.progress >= 1}>
                Huỷ
              </Button>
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
          </div>
        ) : photo.isPending ? (
          <div className="flex items-center gap-2 px-2 pt-1 pb-2 text-meta">
            <ImageIcon className="size-4 shrink-0 text-[var(--color-text-muted)]" aria-hidden />
            <span className="min-w-0 flex-1 truncate">Đang gửi ảnh</span>
          </div>
        ) : (
          files.length > 0 && (
            <ul className="flex gap-2 overflow-x-auto px-1 pt-1.5 pb-2">
              {files.map((file, i) => (
                <li
                  key={`${file.name}-${i}`}
                  className="relative flex w-32 shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--color-surface-2)] p-2 text-xs"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-[var(--color-border)] text-[var(--color-text-muted)]">
                    {isImage(file) ? <ImageIcon className="size-3.5" aria-hidden /> : <Video className="size-3.5" aria-hidden />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">{file.name}</span>
                    <span className="num block text-2xs text-[var(--color-text-muted)]">
                      {Math.max(1, Math.round(file.size / MB))} MB
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Bỏ ${file.name}`}
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    className={cn(
                      "absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-[var(--color-text)] text-[var(--color-bg)]",
                      FOCUS,
                    )}
                  >
                    <X className="size-3" strokeWidth={3} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Đính kèm ảnh hoặc video"
            title="Đính kèm ảnh hoặc video"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className={cn(
              "grid size-9.5 shrink-0 place-items-center rounded-full bg-[var(--color-surface-2)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] disabled:opacity-40",
              files.length > 0 && "text-[var(--color-accent)]",
              FOCUS,
            )}
          >
            <Paperclip className="size-4" aria-hidden />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="video/*,image/jpeg,image/png"
            multiple
            hidden
            aria-label="Chọn ảnh hoặc video"
            onChange={(e) => {
              add(e.target.files)
              e.target.value = "" // chọn lại đúng file cũ vẫn phải gọi onChange
            }}
          />
          {/* text-base (16px) như Input: nhỏ hơn thì iOS Safari phóng to trang khi bàn phím bật. */}
          <input
            aria-label="Câu hỏi"
            placeholder="Hỏi trợ lý…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") send()
            }}
            className="h-9 min-w-0 flex-1 bg-transparent pl-1 text-base text-[var(--color-text)] outline-none placeholder:text-[var(--color-text-muted)]"
          />
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            aria-label="Gửi"
            className={cn(
              "grid size-9.5 shrink-0 place-items-center rounded-full bg-[var(--color-accent)] text-[var(--color-accent-fg)] disabled:opacity-40",
              FOCUS,
            )}
          >
            <ArrowRight className="size-4" strokeWidth={2.4} aria-hidden />
          </button>
        </div>
      </div>
      {problem && (
        <Notice icon={TriangleAlert} tone="warn" role="alert" className="mt-2">
          {problem}
        </Notice>
      )}
      {quotaExceeded && (
        <IconText tone="warn" className="mt-2">
          {/* Câu của máy chủ: hết lượt chấm và gửi quá nhiều video chưa rõ bài là hai giới hạn khác nhau. */}
          {submit.error?.message}
        </IconText>
      )}
      {submit.isError && !quotaExceeded && !cancelled && <IconText className="mt-2">{submit.error.message}</IconText>}
      {photo.isError && <IconText className="mt-2">{photo.error.message}</IconText>}
    </div>
  )
}
