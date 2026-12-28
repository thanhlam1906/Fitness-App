import { Text, View } from "react-native"
import { formatKg } from "@/lib/format"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import { formatTarget } from "@/features/schedule/utils/programDays"
import { cn } from "@/lib/cn"

const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Mục tiêu một bài: "3×5" nhạt, mức tạ đậm, cách nhau bằng khoảng trống chứ không ghép bằng dấu chấm (12-28).
 * `textClass` là cỡ chữ của chỗ đặt, truyền nguyên lớp để NativeWind thấy được.
 */
export function Target({
  ex,
  textClass,
}: {
  ex: Pick<ScheduledExerciseView, "targetSets" | "targetReps" | "targetRepsMax" | "targetLoadKg">
  textClass: string
}) {
  return (
    <View className="flex-row gap-3">
      <Text className={cn(textClass, "text-text-muted")} style={NUM}>
        {formatTarget(ex)}
      </Text>
      {ex.targetLoadKg !== null && (
        <Text className={cn(textClass, "font-semibold text-text")} style={NUM}>
          {formatKg(ex.targetLoadKg)}
        </Text>
      )}
    </View>
  )
}
