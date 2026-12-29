import { Pressable, Text, View } from "react-native"
import { Minus, Plus } from "lucide-react-native"
import { cn } from "@/lib/cn"
import { formatServings } from "@/lib/food"
import { useColors } from "~/lib/theme"

const MIN = 0.5
const MAX = 10

/** Bản mobile của web/src/components/ServingsStepper.tsx: bước 0,5 trong 0,5–10, cùng giới hạn với server. */
export function ServingsStepper({
  value,
  onChange,
  size = "lg",
}: {
  value: number
  onChange: (value: number) => void
  size?: "lg" | "sm"
}) {
  const colors = useColors()
  const step = (dir: 1 | -1) => onChange(Math.min(MAX, Math.max(MIN, value + dir * 0.5)))
  const btn = cn("items-center justify-center rounded-full bg-surface-2", size === "lg" ? "size-11" : "size-7")
  const icon = size === "lg" ? 20 : 14
  return (
    <View className={cn("flex-row items-center justify-center", size === "lg" ? "gap-5" : "gap-1.5")}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Bớt nửa khẩu phần"
        disabled={value <= MIN}
        onPress={() => step(-1)}
        className={cn(btn, value <= MIN && "opacity-40")}
      >
        <Minus color={colors.text} size={icon} />
      </Pressable>
      <Text
        accessibilityLiveRegion="polite"
        className={cn("text-center font-extrabold text-text", size === "lg" ? "min-w-16 text-2xl" : "min-w-6 text-sm")}
      >
        {formatServings(value)}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Thêm nửa khẩu phần"
        disabled={value >= MAX}
        onPress={() => step(1)}
        className={cn(btn, value >= MAX && "opacity-40")}
      >
        <Plus color={colors.text} size={icon} />
      </Pressable>
    </View>
  )
}
