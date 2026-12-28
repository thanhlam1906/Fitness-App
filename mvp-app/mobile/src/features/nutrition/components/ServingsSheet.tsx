import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { MEALS, type Meal, type Nutrients } from "@/features/nutrition/types"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { addTotals } from "@/lib/food"
import { ServingsStepper } from "~/components/ServingsStepper"
import { Sheet, SheetHeader } from "~/components/ui/Sheet"

const ZERO = { kcal: 0, proteinG: 0, carbG: 0, fatG: 0 }

/** Bản mobile của ServingsSheet web: chỉnh khẩu phần và bữa của một món; sửa món có sẵn thì có nút xoá. */
export function ServingsSheet({
  open,
  title,
  portion,
  initialServings,
  initialMeal,
  saving,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean
  title: string
  portion: Nutrients & { portionLabel: string }
  initialServings: number
  initialMeal: Meal
  saving: boolean
  onClose: () => void
  onSave: (servings: number, meal: Meal) => void
  onDelete?: () => void
}) {
  const [servings, setServings] = useState(initialServings)
  const [meal, setMeal] = useState(initialMeal)
  const t = addTotals(ZERO, [{ servings, ...portion }])

  return (
    <Sheet open={open} onClose={onClose} label={title} dismissible={!saving}>
      <SheetHeader
        title={title}
        onCancel={onClose}
        confirmLabel={saving ? "Đang lưu…" : "Lưu"}
        confirmDisabled={saving}
        onConfirm={() => onSave(servings, meal)}
      />
      <View className="px-4 pb-4">
        <Text className="text-center text-[13px] text-text-muted">
          1 khẩu phần là {portion.portionLabel}, {formatNumber(portion.kcal)} calo
        </Text>
        <View className="my-3.5">
          <ServingsStepper value={servings} onChange={setServings} />
        </View>
        <View className="flex-row">
          {[
            [formatNumber(t.kcal), "calo"],
            [`${t.proteinG} g`, "đạm"],
            [`${t.carbG} g`, "tinh bột"],
            [`${t.fatG} g`, "béo"],
          ].map(([value, label]) => (
            <View key={label} className="flex-1 items-center">
              <Text className="text-[15px] font-bold text-text" style={{ fontVariant: ["tabular-nums"] }}>
                {value}
              </Text>
              <Text className="text-[11px] text-text-muted">{label}</Text>
            </View>
          ))}
        </View>
        <Text className="mt-3.5 text-[13px] text-text-muted">Bữa</Text>
        <View accessibilityRole="radiogroup" className="mt-2 flex-row gap-1.5">
          {MEALS.map((m) => (
            <Pressable
              key={m.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: meal === m.value }}
              onPress={() => setMeal(m.value)}
              className={cn("h-9 flex-1 items-center justify-center rounded-[10px]", meal === m.value ? "bg-accent" : "bg-surface-2")}
            >
              <Text className={cn("text-[13px] font-semibold", meal === m.value ? "text-accent-fg" : "text-text")}>{m.short}</Text>
            </Pressable>
          ))}
        </View>
        {onDelete && (
          <Pressable accessibilityRole="button" disabled={saving} onPress={onDelete} className="mt-4 items-center py-2">
            <Text className="text-sm font-semibold text-text-muted">Xoá món khỏi ngày này</Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  )
}
