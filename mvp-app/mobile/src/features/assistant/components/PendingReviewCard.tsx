import { Text, View } from "react-native"
import { TriangleAlert } from "lucide-react-native"
import type { Review } from "@/features/review/types"
import { IconCircle, IconText } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { useLiveReview, useReviewComment } from "~/features/assistant/api/useThreads"

/**
 * Lần chấm chưa có tin nhận xét, bản mobile của PendingReviewCard web: poll tới khi analyzer xong, rồi nhờ máy chủ
 * tạo tin nhận xét và tải lại cuộc trò chuyện; tin đó thay chỗ thẻ này.
 */
export function PendingReviewCard({ threadId, review }: { threadId: string; review: Review }) {
  const current = useLiveReview(review).data
  const comment = useReviewComment(threadId, review.id, current.status === "DONE" || current.status === "REJECTED")

  if (current.status === "FAILED") {
    return (
      <View className="flex-row items-center gap-3 rounded-lg border border-border bg-surface p-3.5">
        <IconCircle icon={TriangleAlert} tone="danger" size={40} iconSize={20} />
        <View className="flex-1">
          {/* Máy không chấm gì ở lần nhận bài: nói đúng việc hỏng và cách đi tiếp. */}
          <Text className="text-[15px] font-bold text-text">
            {current.kind === "DETECT" ? "Chưa xem được video" : "Chấm không thành công"}
          </Text>
          {current.kind === "DETECT" ? (
            <Text className="mt-0.5 text-[13px] text-text-muted">Bạn gõ tên bài muốn chấm, ví dụ "push-up".</Text>
          ) : (
            current.error && <Text className="mt-0.5 text-[13px] text-text-muted">{current.error}</Text>
          )}
        </View>
      </View>
    )
  }

  return (
    <View className="rounded-lg border border-border bg-surface px-3.5 pb-3.5 pt-3">
      {/* Lần nhận bài chưa có bài: máy đang xem video là bài gì (design-nhan-bai-video-v1). */}
      <Text className="text-base font-extrabold text-text">
        {current.kind === "DETECT" ? "Video của bạn" : (current.exerciseName ?? "Chấm form")}
      </Text>
      {comment.isError ? (
        <>
          <IconText className="mt-2">{comment.error.message}</IconText>
          <Button variant="secondary" size="sm" className="mt-2 self-start" onPress={() => void comment.refetch()}>
            Thử lại
          </Button>
        </>
      ) : (
        // Chờ bằng hình, không bằng chữ: khung xám có vệt sáng lướt ở chỗ kết quả sắp hiện.
        <View accessible accessibilityLabel={current.kind === "DETECT" ? "Đang xem video" : "Đang chấm"}>
          <Skeleton className="mt-2.5 h-24 rounded-md" />
          <View className="mt-2.5 flex-row gap-2">
            <Skeleton className="h-3 w-[55%]" />
            <Skeleton className="h-3 w-1/4" />
          </View>
          <Text className="mt-2 text-[13px] text-text-muted">Không cần đợi ở đây, lát quay lại là thấy kết quả.</Text>
        </View>
      )}
    </View>
  )
}
