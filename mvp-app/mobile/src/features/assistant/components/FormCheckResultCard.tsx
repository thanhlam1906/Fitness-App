import { Text, View } from "react-native"
import { CircleAlert } from "lucide-react-native"
import { resultView } from "@/features/assistant/utils/resultView"
import type { Review } from "@/features/review/types"
import { checkDetails, checkLabel } from "@/features/review/utils/reviewView"
import { cn } from "@/lib/cn"
import { Notice } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { WrongFeedbackButton } from "~/features/feedback/components/WrongFeedbackButton"
import { VerdictChip } from "~/features/review/components/VerdictChip"

/**
 * Thẻ kết quả chấm form, bản mobile của FormCheckResultCard web: code dựng toàn bộ từ kết quả analyzer, nhận xét của
 * trợ lý ở chữ của tin bên dưới. "Gửi thêm video" gắn lần chấm này làm lần trước để chấm gộp.
 */
/**
 * onSendMore: mở lựa chọn quay hay chọn video của ô nhập. Chỉ thẻ đang là đích gộp của ô nhập (videoTarget) mới có,
 * thẻ cũ hơn thì không: bấm ở thẻ cũ mà video lại gộp vào thẻ khác là sai lời nút.
 */
export function FormCheckResultCard({ review, onSendMore }: { review: Review; onSendMore?: () => void }) {
  const { badClips, canSendMore, overall, sendMoreLabel } = resultView(review)

  return (
    <View className="rounded-lg border border-border bg-surface px-3.5 pb-3.5 pt-3">
      <View className="flex-row items-center gap-2">
        <Text className="flex-1 text-base font-extrabold text-text">{review.exerciseName ?? "Kết quả chấm form"}</Text>
        {overall && (
          <View className={cn("rounded-full px-2.5 py-1", overall === "ok" ? "bg-success-tint" : "bg-danger-tint")}>
            <Text className={cn("text-xs font-bold", overall === "ok" ? "text-success" : "text-danger")}>
              {overall === "ok" ? "Kỹ thuật ổn" : "Có lỗi cần sửa"}
            </Text>
          </View>
        )}
      </View>

      {review.checks.map((check, i) => (
        <View key={check.id} className={cn("py-2.5", i > 0 && "border-t border-border")}>
          <View className="flex-row items-center gap-2">
            <Text className="flex-1 text-sm font-bold text-text">{checkLabel(check)}</Text>
            <VerdictChip verdict={check.verdict} />
          </View>
          {checkDetails(check).map((line) => (
            <Text key={line} className="mt-1 text-xs leading-[18px] text-text-muted" style={{ fontVariant: ["tabular-nums"] }}>
              {line}
            </Text>
          ))}
          {check.cueTextVi && <Text className="mt-1 text-[13px] leading-[18px] text-text">{check.cueTextVi}</Text>}
          {/* Bất biến: mọi kết luận máy chấm có nút "cái này sai". Mục chưa chấm không có kết luận nào. */}
          {check.verdict !== "NOT_APPLICABLE" && (
            <View className="mt-1">
              <WrongFeedbackButton source={{ reviewResultId: check.id }} />
            </View>
          )}
        </View>
      ))}

      {badClips.map((clip) => (
        <Notice key={clip.index} icon={CircleAlert} tone="warn" className="mt-2.5">
          <Text className="font-semibold">Video {clip.index} chưa chấm được: </Text>
          {clip.message}
        </Notice>
      ))}

      {canSendMore && onSendMore && (
        <Button variant="secondary" size="sm" className="mt-3" onPress={onSendMore}>
          {sendMoreLabel}
        </Button>
      )}

      {review.status === "DONE" && (
        <Text className="mt-3 text-[11px] leading-4 text-text-muted">
          Chấm theo số đo góc khớp và quy chuẩn HLV đặt, có thể sai, không phải đánh giá y tế.
        </Text>
      )}
    </View>
  )
}
