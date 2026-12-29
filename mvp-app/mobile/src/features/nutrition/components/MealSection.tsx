import { Pressable, Text, View } from "react-native"
import { Check, Plus } from "lucide-react-native"
import type { MealEntry } from "@/features/nutrition/types"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { lineKcal, servingsLabel } from "@/lib/food"
import { useColors } from "~/lib/theme"

/** Bản mobile của MealSection web: ô vuông tích đã ăn, bấm tên món để sửa, "Thêm món" ở cuối. */
export function MealSection({
  label,
  entries,
  onToggle,
  onEdit,
  onAdd,
}: {
  label: string
  entries: MealEntry[]
  onToggle: (entry: MealEntry) => void
  onEdit: (entry: MealEntry) => void
  onAdd: () => void
}) {
  const colors = useColors()
  const total = entries.reduce((sum, e) => sum + lineKcal(e), 0)
  return (
    <View accessibilityLabel={label} className="mt-4.5">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-[15px] font-bold text-text">{label}</Text>
        {entries.length > 0 && <Text className="text-[13px] text-text-muted">{formatNumber(total)} calo</Text>}
      </View>
      {entries.map((e) => (
        <View key={e.id} className="flex-row items-center gap-2.5 border-b border-border py-2.5">
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={`Đã ăn ${e.foodName}`}
            accessibilityState={{ checked: e.eaten }}
            onPress={() => onToggle(e)}
            hitSlop={8}
            className={cn(
              "size-5.5 items-center justify-center rounded-[6px] border-[1.5px]",
              e.eaten ? "border-accent bg-accent" : "border-text-muted",
            )}
          >
            {e.eaten && <Check color={colors["accent-fg"]} size={14} strokeWidth={3} />}
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => onEdit(e)} className="min-w-0 flex-1">
            <Text className="text-base text-text">{e.foodName}</Text>
            <Text className="text-xs text-text-muted">{servingsLabel(e.servings, e.portionLabel)}</Text>
          </Pressable>
          <Text className="text-sm text-text-muted">{formatNumber(lineKcal(e))}</Text>
        </View>
      ))}
      <Pressable accessibilityRole="button" onPress={onAdd} className="flex-row items-center gap-1.5 py-2.5">
        <Plus color={colors.accent} size={16} />
        <Text className="text-sm font-semibold text-accent">Thêm món</Text>
      </Pressable>
    </View>
  )
}
