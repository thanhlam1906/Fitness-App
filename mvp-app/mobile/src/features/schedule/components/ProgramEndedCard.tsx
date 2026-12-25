import { Text, View } from "react-native"
import { useRouter } from "expo-router"
import type { ScheduledWorkoutView } from "@/features/schedule/types"
import { IconText } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { useContinueProgram } from "~/features/schedule/api/useEditSchedule"

// Nút 36px cho gọn, vùng bấm nới lên 48px.
const SMALL = { size: "sm", className: "h-9 grow px-1", textClassName: "text-[13px]", hitSlop: { top: 6, bottom: 6 } } as const

/** Lịch đã hết: tập tiếp lịch này, chọn lịch khác hay tự thiết kế — bản mobile của ProgramEndedCard web. */
export function ProgramEndedCard({ workouts }: { workouts: ScheduledWorkoutView[] }) {
  const router = useRouter()
  const continuing = useContinueProgram()
  const done = workouts.filter((w) => w.status === "DONE").length
  return (
    <View className="mt-3.5 rounded-lg border border-border bg-surface px-3.5 pb-3.5 pt-3">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text className="text-[15px] font-bold text-text">Lịch tập đã kết thúc</Text>
        <Text className="text-[13px] text-text-muted" style={{ fontVariant: ["tabular-nums"] }}>
          đã tập {done}/{workouts.length} buổi
        </Text>
      </View>
      <View className="mt-2.5 flex-row flex-wrap gap-1.5">
        <Button {...SMALL} disabled={continuing.isPending} onPress={() => continuing.mutate()}>
          {continuing.isPending ? "Đang xếp lịch…" : "Tập tiếp 4 tuần"}
        </Button>
        <Button {...SMALL} variant="secondary" onPress={() => router.push("/program")}>
          Chọn lịch khác
        </Button>
        <Button {...SMALL} variant="secondary" onPress={() => router.push("/my-schedule")}>
          Tự thiết kế
        </Button>
      </View>
      {continuing.isError && (
        <IconText small className="mt-2.5">
          Chưa xếp được lịch: {continuing.error.message}
        </IconText>
      )}
    </View>
  )
}
