import { Image, Text, View } from "react-native"
import type { FormCheckStart } from "@/features/assistant/types"
import { parseFilmingGuide } from "@/features/review/types"
import { angleNote } from "@/features/review/utils/reviewView"
import { VIEW_NAME, VIEW_ORDER, type ViewCode } from "@/lib/formMeasures"
import { ClipPicker } from "~/features/assistant/components/ClipPicker"
import { assetUrl } from "~/lib/config"

/** Ảnh minh hoạ từng góc lấy từ web/public/form-check (người đứng thẳng, dùng chung mọi bài). */
const ANGLE_IMAGE: Record<ViewCode, { src: string; alt: string }> = {
  SAGITTAL: { src: "/form-check/goc-ngang.jpg", alt: "Điện thoại đặt bên hông, máy thấy người tập nhìn nghiêng." },
  FRONTAL: { src: "/form-check/goc-chinh-dien.jpg", alt: "Điện thoại đặt thẳng trước mặt, người tập quay mặt vào máy." },
  DIAGONAL: { src: "/form-check/goc-cheo.jpg", alt: "Điện thoại đặt chéo 45 độ phía trước người tập." },
}

/** Câu dặn mặc định khi admin bỏ trống ô tương ứng, cùng chữ với thẻ web. */
const TIPS: { label: string; key: "distance" | "lighting" | "duration"; fallback: string }[] = [
  { label: "Khoảng cách", key: "distance", fallback: "Cách 2–3 m, cả người trong khung suốt set." },
  { label: "Ánh sáng", key: "lighting", fallback: "Ánh sáng từ phía trước, tránh ngược sáng." },
  { label: "Độ dài", key: "duration", fallback: "Quay 3–5 rep là đủ, tối đa 30 giây." },
]

/** Thẻ chấm form trong trợ lý, bản mobile của FormCheckStartCard web: mọi chữ từ dữ liệu admin. */
export function FormCheckStartCard({ threadId, formCheck }: { threadId: string; formCheck: FormCheckStart }) {
  const guide = parseFilmingGuide(formCheck.filmingGuide)
  const views = VIEW_ORDER.filter((v) => formCheck.neededViews.includes(v))
  return (
    <View className="mt-2.5 rounded-lg border border-border bg-surface px-3.5 pb-3.5 pt-3">
      <Text className="text-base font-extrabold text-text">Chấm form: {formCheck.nameEn}</Text>
      <Text className="mt-0.5 text-[13px] text-text-muted" style={{ fontVariant: ["tabular-nums"] }}>
        {`Bài này cần ${views.length} góc quay, mỗi góc một video.`}
      </Text>
      <View className="mt-2 flex-row flex-wrap gap-2">
        {views.map((view) => {
          const note = angleNote(guide, view)
          return (
            <View key={view} className="w-[48%] overflow-hidden rounded-md bg-surface-2">
              <Image
                source={{ uri: assetUrl(ANGLE_IMAGE[view].src) }}
                accessibilityLabel={ANGLE_IMAGE[view].alt}
                className="h-[84px] w-full"
                resizeMode="cover"
              />
              <View className="px-2 pb-2 pt-1.5">
                <Text className="text-[13px] font-bold text-text">{VIEW_NAME[view]}</Text>
                {note && <Text className="text-xs leading-4 text-text-muted">{note}</Text>}
              </View>
            </View>
          )
        })}
      </View>
      <View className="mt-2 gap-1">
        {TIPS.map((tip) => (
          <Text key={tip.key} className="text-[13px] leading-[18px] text-text">
            <Text className="font-semibold text-text-muted">{tip.label}: </Text>
            {guide?.[tip.key]?.trim() || tip.fallback}
          </Text>
        ))}
      </View>
      <ClipPicker exerciseId={formCheck.exerciseId} threadId={threadId} />
    </View>
  )
}
