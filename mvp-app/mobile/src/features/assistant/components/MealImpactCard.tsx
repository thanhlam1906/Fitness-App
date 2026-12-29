import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { Check, Search, X } from "lucide-react-native"
import type { MealImpact, MealImpactItem } from "@/features/assistant/types"
import { MEALS, type Food, type Meal, type Totals } from "@/features/nutrition/types"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { addTotals, defaultMeal, diffLabel } from "@/lib/food"
import { FoodPicker } from "~/components/FoodPicker"
import { IconText } from "~/components/StatusViews"
import { ServingsStepper } from "~/components/ServingsStepper"
import { Button } from "~/components/ui/Button"
import { useLogMeal } from "~/features/assistant/api/useFoodPhoto"
import { useFoods } from "~/features/nutrition/api/useMeals"
import { useColors } from "~/lib/theme"

const FRAME = "mt-2.5 rounded-lg border border-border bg-surface px-3.5 pb-3.5 pt-3"
const ROWS: { key: keyof Totals; label: string; unit: string }[] = [
  { key: "kcal", label: "Calo", unit: "" },
  { key: "proteinG", label: "Đạm", unit: " g" },
  { key: "carbG", label: "Tinh bột", unit: " g" },
  { key: "fatG", label: "Béo", unit: " g" },
]

function toItem(food: Food): MealImpactItem {
  return { foodId: food.id, nameVi: food.nameVi, portionLabel: food.portionLabel, servings: 1, kcal: food.kcal, proteinG: food.proteinG, carbG: food.carbG, fatG: food.fatG }
}

/**
 * Bản mobile của MealImpactCard web (mockup doc/mockup-thuc-don khung 3, 3b, 3c): xem thử, chỉ khi bấm "Thêm vào thực đơn hôm nay"
 * mới ghi vào thực đơn (thêm thành món dự kiến, chưa tích đã ăn). Số sau khi chỉnh do code tính lại; số ghi do server lấy từ DB.
 */
export function MealImpactCard({ impact, messageId, threadId }: { impact: MealImpact; messageId: string; threadId: string }) {
  const colors = useColors()
  const [items, setItems] = useState(impact.items)
  const [meal, setMeal] = useState<Meal>(() => defaultMeal(new Date()))
  const [picking, setPicking] = useState<number | "add" | null>(null)
  const foods = useFoods()
  const log = useLogMeal(threadId, impact.date)

  if (impact.loggedMeal) {
    const label = MEALS.find((m) => m.value === impact.loggedMeal)?.label.toLowerCase()
    return (
      <View className={FRAME}>
        <Text className="font-extrabold text-text">{(impact.loggedItems ?? impact.items).map((i) => i.nameVi).join(", ")}</Text>
        <View className="mt-2.5 flex-row items-center gap-2 rounded-[10px] bg-accent-tint px-2.5 py-2">
          <Check color={colors.accent} size={14} strokeWidth={3} />
          <Text className="text-[13px] font-semibold text-accent">Đã thêm vào {label}</Text>
        </View>
      </View>
    )
  }

  const after = addTotals(impact.before, items)
  const target = impact.target

  function pick(food: Food) {
    setItems(picking === "add" || picking === null ? [...items, toItem(food)] : items.map((it, i) => (i === picking ? { ...toItem(food), servings: it.servings } : it)))
    setPicking(null)
  }

  return (
    <View className={FRAME}>
      {items.length === 0 ? (
        <>
          <Text className="font-extrabold text-text">Chọn món gần giống nhất</Text>
          <Button variant="secondary" size="sm" className="mt-2.5" onPress={() => setPicking("add")}>
            <Search color={colors.text} size={16} />
            <Text className="text-sm font-bold text-text">Chọn món</Text>
          </Button>
        </>
      ) : (
        <>
          <Text className="font-extrabold text-text">Nếu ăn thêm</Text>
          {items.map((it, i) => (
            <View key={`${it.foodId}-${i}`} className="flex-row items-center gap-2 border-b border-border py-2">
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-semibold text-text">{it.nameVi}</Text>
                <View className="flex-row gap-2">
                  <Text className="text-xs text-text-muted">{it.portionLabel}</Text>
                  <Text className="text-xs text-text-muted">
                    <Text className="font-semibold text-text">{formatNumber(it.kcal)}</Text> calo
                  </Text>
                </View>
              </View>
              <ServingsStepper size="sm" value={it.servings} onChange={(servings) => setItems(items.map((x, j) => (j === i ? { ...x, servings } : x)))} />
              <Pressable accessibilityRole="button" accessibilityLabel={`Đổi ${it.nameVi}`} onPress={() => setPicking(i)} hitSlop={6}>
                <Text className="text-[13px] font-semibold text-accent">Đổi</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Bỏ ${it.nameVi}`} onPress={() => setItems(items.filter((_, j) => j !== i))} hitSlop={6}>
                <X color={colors["text-muted"]} size={16} />
              </Pressable>
            </View>
          ))}
          <View className="mt-2.5 gap-1">
            {ROWS.map((r) => (
              <View key={r.key} className="flex-row justify-between">
                <Text className="text-[13px] text-text-muted">{r.label}</Text>
                <Text className="text-[13px] text-text" style={{ fontVariant: ["tabular-nums"] }}>
                  {formatNumber(impact.before[r.key])} → <Text className="font-bold">{formatNumber(after[r.key])}</Text>
                  {target && (
                    <Text className="text-xs text-text-muted">
                      {" "}
                      / {formatNumber(target[r.key])}
                      {r.unit}
                    </Text>
                  )}
                </Text>
              </View>
            ))}
          </View>
          {target && (
            <Text className="mt-1.5 text-[13px] text-text-muted">
              {capitalize(diffLabel(after.kcal, target.kcal))} calo
            </Text>
          )}
          <Text className="mt-2.5 text-[13px] text-text-muted">Ghi vào bữa</Text>
          <View accessibilityRole="radiogroup" className="mt-1.5 flex-row gap-1.5">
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
          <Button
            className="mt-3"
            size="sm"
            disabled={log.isPending}
            onPress={() => log.mutate({ messageId, meal, items: items.map((it) => ({ foodId: it.foodId, servings: it.servings })) })}
          >
            {log.isPending ? "Đang thêm…" : "Thêm vào thực đơn hôm nay"}
          </Button>
          {log.isError && <IconText className="mt-2">{log.error.message}</IconText>}
        </>
      )}
      {picking !== null && (
        <FoodPicker open title={picking === "add" ? "Chọn món" : "Đổi món"} foods={foods.data} onClose={() => setPicking(null)} onPick={pick} />
      )}
    </View>
  )
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
