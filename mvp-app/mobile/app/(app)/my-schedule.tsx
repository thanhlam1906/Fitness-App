import { Text, View } from "react-native"
import { BackLink } from "~/components/BackLink"
import { Screen } from "~/components/Screen"
import { ScheduleBuilder } from "~/features/schedule/components/ScheduleBuilder"
import { useOpenFirstWorkout } from "~/features/schedule/api/useSchedule"

/** "Tự thiết kế lịch" (doc/design-ui-m3-v1.md §3) — bản mobile của MySchedulePage web, bỏ câu giải thích (người dùng chốt 12-25). */
export default function MyScheduleScreen() {
  const openFirstWorkout = useOpenFirstWorkout()
  return (
    <Screen>
      <BackLink label="Lịch" fallback="/schedule" />
      <Text className="mt-3 text-[28px] font-extrabold leading-[35px] tracking-[-0.5px] text-text">Tự thiết kế lịch</Text>
      <View className="mt-5">
        <ScheduleBuilder onCreated={openFirstWorkout} />
      </View>
    </Screen>
  )
}
