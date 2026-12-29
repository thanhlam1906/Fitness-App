import { Pressable, Text, View } from "react-native"
import { ChevronLeft, ChevronRight } from "lucide-react-native"
import { parseIso } from "@/features/schedule/utils/weeks"
import { cn } from "@/lib/cn"
import { useColors } from "~/lib/theme"

const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]

/** Bản mobile của DayStrip web: 7 ngày, chấm dưới ngày = có món, mũi tên sang tuần trước/sau. */
export function DayStrip({
  days,
  selected,
  hasMeals,
  onSelect,
  onShiftWeek,
}: {
  days: string[]
  selected: string
  hasMeals: (iso: string) => boolean
  onSelect: (iso: string) => void
  onShiftWeek?: (dir: 1 | -1) => void
}) {
  const colors = useColors()
  return (
    <View className="flex-row items-center gap-1">
      {onShiftWeek && (
        <Pressable accessibilityRole="button" accessibilityLabel="Tuần trước" onPress={() => onShiftWeek(-1)} className="p-1">
          <ChevronLeft color={colors["text-muted"]} size={16} />
        </Pressable>
      )}
      <View className="flex-1 flex-row gap-1">
        {days.map((iso) => {
          const date = parseIso(iso)
          const current = iso === selected
          const dot = hasMeals(iso)
          return (
            <Pressable
              key={iso}
              accessibilityRole="button"
              accessibilityState={{ selected: current }}
              accessibilityLabel={`${WEEKDAY[date.getDay()]} ${date.getDate()}/${date.getMonth() + 1}`}
              onPress={() => onSelect(iso)}
              className={cn("flex-1 items-center rounded-[10px] pt-1.5 pb-2", current && "bg-accent")}
            >
              <Text className={cn("text-xs", current ? "text-accent-fg" : "text-text-muted")}>{WEEKDAY[date.getDay()]}</Text>
              <Text className={cn("mt-0.5 text-base font-bold", current ? "text-accent-fg" : "text-text")}>{date.getDate()}</Text>
              <View
                className={cn(
                  "mt-1 size-1 rounded-full",
                  dot ? (current ? "bg-accent-fg" : "bg-text-muted") : "bg-transparent",
                )}
              />
            </Pressable>
          )
        })}
      </View>
      {onShiftWeek && (
        <Pressable accessibilityRole="button" accessibilityLabel="Tuần sau" onPress={() => onShiftWeek(1)} className="p-1">
          <ChevronRight color={colors["text-muted"]} size={16} />
        </Pressable>
      )}
    </View>
  )
}
