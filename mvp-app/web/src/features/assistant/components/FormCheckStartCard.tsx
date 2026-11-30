import { parseFilmingGuide } from "@/features/review/types"
import { angleNote } from "@/features/review/utils/reviewView"
import { VIEW_NAME, VIEW_ORDER, type ViewCode } from "@/lib/formMeasures"
import { ClipUploader } from "@/features/assistant/components/ClipUploader"
import { CARD_FRAME } from "@/features/assistant/components/cardFrame"
import type { FormCheckStart } from "@/features/assistant/types"

/** Ảnh minh hoạ từng góc ở public/form-check (người đứng thẳng, dùng chung mọi bài). */
const ANGLE_IMAGE: Record<ViewCode, { src: string; alt: string }> = {
  SAGITTAL: { src: "/form-check/goc-ngang.jpg", alt: "Điện thoại đặt bên hông, máy thấy người tập nhìn nghiêng." },
  FRONTAL: { src: "/form-check/goc-chinh-dien.jpg", alt: "Điện thoại đặt thẳng trước mặt, người tập quay mặt vào máy." },
  DIAGONAL: { src: "/form-check/goc-cheo.jpg", alt: "Điện thoại đặt chéo 45 độ phía trước người tập." },
}

/** Câu dặn mặc định khi admin bỏ trống ô tương ứng, cùng chữ mờ trong ô ở form admin (FilmingGuideFields). */
const TIPS: { label: string; key: "distance" | "lighting" | "duration"; fallback: string }[] = [
  { label: "Khoảng cách", key: "distance", fallback: "Cách 2–3 m, cả người trong khung suốt set." },
  { label: "Ánh sáng", key: "lighting", fallback: "Ánh sáng từ phía trước, tránh ngược sáng." },
  { label: "Độ dài", key: "duration", fallback: "Quay 3–5 rep là đủ, tối đa 30 giây." },
]

/**
 * Thẻ chấm form trong trợ lý (mockup doc/mockup-cham-form-chat khung 2). Góc cần quay theo khớp admin bật, hướng dẫn
 * quay admin nhập: mọi chữ trong thẻ đến từ dữ liệu, không do model viết.
 */
export function FormCheckStartCard({ threadId, formCheck }: { threadId: string; formCheck: FormCheckStart }) {
  const guide = parseFilmingGuide(formCheck.filmingGuide)
  // Cùng thứ tự góc ở mọi nơi (Ngang → Chính diện → Chéo), không theo thứ tự máy chủ trả.
  const views = VIEW_ORDER.filter((v) => formCheck.neededViews.includes(v))
  return (
    <div className={`${CARD_FRAME} mt-2.5`}>
      <div className="text-title font-extrabold tracking-[-0.01em]">Chấm form: {formCheck.nameEn}</div>
      <p className="num mt-0.5 text-meta text-[var(--color-text-muted)]">
        {`Bài này cần ${views.length} góc quay, mỗi góc một video.`}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {views.map((view) => (
          <figure key={view} className="overflow-hidden rounded-[var(--radius-md)] bg-[var(--color-surface-2)]">
            <img src={ANGLE_IMAGE[view].src} alt={ANGLE_IMAGE[view].alt} className="block h-[92px] w-full object-cover" />
            <figcaption className="px-2 pt-1.5 pb-2 text-xs leading-snug text-[var(--color-text-muted)]">
              <b className="block text-meta text-[var(--color-text)]">{VIEW_NAME[view]}</b>
              {angleNote(guide, view)}
            </figcaption>
          </figure>
        ))}
      </div>
      <ul className="mt-2 flex flex-col gap-1 text-meta leading-snug">
        {TIPS.map((tip) => (
          <li key={tip.key}>
            <b className="font-semibold text-[var(--color-text-muted)]">{tip.label}:</b>{" "}
            {guide?.[tip.key]?.trim() || tip.fallback}
          </li>
        ))}
      </ul>
      <ClipUploader exerciseId={formCheck.exerciseId} threadId={threadId} />
    </div>
  )
}
