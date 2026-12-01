import { Text, View } from "react-native"
import { useRouter } from "expo-router"
import { Info } from "lucide-react-native"
import type { MealDay, Totals } from "@/features/nutrition/types"
import { basisLine } from "@/features/nutrition/utils/meals"
import { formatNumber } from "@/lib/format"
import { diffLabel } from "@/lib/food"
import { WrongFeedbackButton } from "~/features/feedback/components/WrongFeedbackButton"
import { colors } from "~/theme"

const MACROS: { key: keyof Totals; label: string }[] = [
  { key: "proteinG", label: "Đạm" },
  { key: "carbG", label: "Tinh bột" },
  { key: "fatG", label: "Béo" },
]

/** Bản mobile của TotalsPanel web: Dự kiến cả ngày và Đã ăn so với mức nên ăn; vượt mức chỉ ghi "vượt N". */
export function TotalsPanel({ day }: { day: MealDay }) {
  const router = useRouter()
  const { planned, eaten, target } = day
  const pct = (v: number) => (target ? Math.min(100, (v / target.kcal) * 100) : 0)

  return (
    <View accessibilityLabel="Tổng cả ngày" className="rounded-[14px] border border-border bg-surface p-3.5">
      <Text className="text-[13px] text-text-muted">Dự kiến cả ngày</Text>
      <View className="mt-0.5 flex-row items-baseline gap-1.5">
        <Text className="text-[28px] font-extrabold text-text">{formatNumber(planned.kcal)}</Text>
        <Text className="text-[15px] text-text-muted">
          {target ? `/ ${formatNumber(target.kcal)} calo · ${diffLabel(planned.kcal, target.kcal)}` : "calo"}
        </Text>
      </View>
      {target && (
        <View className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
          <View className="absolute inset-y-0 left-0 rounded-full bg-accent opacity-35" style={{ width: `${pct(planned.kcal)}%` }} />
          <View className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${pct(eaten.kcal)}%` }} />
        </View>
      )}
      <View className="mt-2 flex-row gap-3.5">
        <Text className="text-xs text-text-muted">Đã ăn {formatNumber(eaten.kcal)}</Text>
        <Text className="text-xs text-text-muted">Còn trong thực đơn {formatNumber(planned.kcal - eaten.kcal)}</Text>
      </View>
      <View className="mt-3 flex-row gap-2">
        {MACROS.map((m) => (
          <View key={m.key} className="flex-1 rounded-[10px] bg-surface-2 px-2.5 py-2">
            <Text className="text-xs text-text-muted">{m.label}</Text>
            <Text className="mt-0.5 text-[15px] font-bold text-text">
              {formatNumber(planned[m.key])}{" "}
              <Text className="text-xs font-normal text-text-muted">{target ? `/ ${formatNumber(target[m.key])} g` : "g"}</Text>
            </Text>
          </View>
        ))}
      </View>
      {target ? (
        <View className="mt-2.5 gap-1">
          <Text className="text-xs leading-relaxed text-text-muted">{basisLine(target)}</Text>
          <WrongFeedbackButton source={{ nutritionTarget: true }} />
        </View>
      ) : (
        <View className="mt-2.5 flex-row items-start gap-2.5 rounded-[10px] bg-surface-2 px-3 py-2.5">
          <Info color={colors.accent} size={16} />
          <Text className="flex-1 text-[13px] text-text">
            Điền chiều cao, cân nặng và năm sinh ở{" "}
            <Text accessibilityRole="link" onPress={() => router.push("/settings/profile")} className="text-accent">
              Hồ sơ
            </Text>{" "}
            để biết mức nên ăn.
          </Text>
        </View>
      )}
    </View>
  )
}
