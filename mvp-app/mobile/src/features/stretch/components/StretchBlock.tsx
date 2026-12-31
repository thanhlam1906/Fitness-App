import { Image, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { Check } from "lucide-react-native"
import { actionLabel, holdLabel, minutesLabel, startIndex } from "@/features/stretch/utils/stretch"
import { exerciseImageUrl } from "@/lib/exerciseImage"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { useStretchDay } from "~/features/stretch/api/useStretches"
import { API_URL } from "~/lib/config"
import { useColors } from "~/lib/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }

/** Bản mobile của web/src/features/stretch/components/StretchBlock.tsx: khối giãn cơ dưới khối Ngày nghỉ. */
export function StretchBlock({ date }: { date: string }) {
  const colors = useColors()
  const router = useRouter()
  const day = useStretchDay(date)
  if (day.isLoading) return <StretchBlockSkeleton />
  // Khối thêm vào cho ngày nghỉ, không phải việc chính của màn: tải hỏng thì thôi không hiện.
  const items = day.data?.items ?? []
  if (items.length === 0) return null

  const allDone = items.every((s) => s.done)
  return (
    <View accessibilityLabel="Giãn cơ" className="mt-[18px]">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-shrink">
          <Text accessibilityRole="header" className="text-[18px] font-extrabold text-text">
            Giãn cơ
          </Text>
          <Text className="mt-0.5 text-[13px] text-text-muted">{minutesLabel(items)}</Text>
        </View>
        {/* Nút gọn cùng hàng tiêu đề, người dùng chọn 12-30; Làm lại là việc phụ nên không tô. */}
        <Button
          variant={allDone ? "secondary" : "primary"}
          className={allDone ? "h-9 min-h-0 bg-bg px-4" : "h-9 min-h-0 px-4"}
          textClassName="text-sm"
          onPress={() => router.push(`/stretch/${date}?bai=${startIndex(items)}`)}
        >
          {actionLabel(items)}
        </Button>
      </View>
      <View className="mt-2">
        {items.map((s, i) => (
          <View key={s.slug} className={i === 0 ? "flex-row items-center gap-3 py-2.5" : "flex-row items-center gap-3 border-t border-border py-2.5"}>
            {/* Ảnh tư thế nằm, quỳ rộng ngang: khung 64×48 hiện trọn hình trên nền trắng, không cắt. */}
            <Image
              source={{ uri: `${API_URL}${exerciseImageUrl(s.slug, "still", s.imageVersion ?? undefined)}` }}
              className="h-12 w-16 rounded-md bg-white"
              resizeMode="contain"
            />
            <View className="min-w-0 flex-1">
              <Text className="text-[15px] font-semibold text-text">{s.name}</Text>
              <Text className="mt-0.5 text-[13px] text-text-muted" style={NUM}>
                {holdLabel(s)}
              </Text>
            </View>
            {s.done && (
              <View accessible accessibilityLabel="Đã giãn" className="size-6 items-center justify-center rounded-full bg-accent">
                <Check size={14} strokeWidth={4} color={colors["accent-fg"]} />
              </View>
            )}
          </View>
        ))}
      </View>
    </View>
  )
}

function StretchBlockSkeleton() {
  return (
    <View accessible accessibilityLabel="Đang tải" className="mt-6">
      <View className="flex-row items-center justify-between gap-3">
        <View>
          <Skeleton className="h-6 w-24" />
          <Skeleton className="mt-1.5 h-4 w-32" />
        </View>
        <Skeleton className="h-9 w-24 rounded-btn" />
      </View>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} className="flex-row items-center gap-3 py-3">
          <Skeleton className="h-12 w-16" />
          <View className="flex-1">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-1.5 h-3.5 w-24" />
          </View>
        </View>
      ))}
    </View>
  )
}
