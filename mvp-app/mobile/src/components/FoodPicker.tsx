import { useState } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import { ChevronRight, Search } from "lucide-react-native"
import { formatNumber } from "@/lib/format"
import { filterFoods } from "@/lib/food"
import { Input } from "~/components/ui/Input"
import { Sheet, SheetHeader } from "~/components/ui/Sheet"
import { Skeleton } from "~/components/ui/Skeleton"
import { colors } from "~/theme"

type PickableFood = { id: string; nameVi: string; portionLabel: string; kcal: number }

/** Như web: hơn 50 dòng thì gõ thêm chữ, khung trượt điện thoại không cần cuộn hàng trăm dòng. */
const LIMIT = 50

/**
 * Bản mobile của web/src/components/FoodPicker.tsx: khung tìm món dùng ở tab Thực đơn và nút "Đổi"/"Chọn món" của thẻ
 * trợ lý. Chỉ chọn được món trong danh sách admin quản lý.
 */
export function FoodPicker<T extends PickableFood>({
  open,
  title,
  foods,
  onClose,
  onPick,
}: {
  open: boolean
  title: string
  foods: T[] | undefined
  onClose: () => void
  onPick: (food: T) => void
}) {
  const [query, setQuery] = useState("")
  const shown = foods ? filterFoods(foods, query).slice(0, LIMIT) : []

  return (
    <Sheet open={open} onClose={onClose} label={title} className="h-[80%]">
      <SheetHeader title={title} onCancel={onClose} cancelLabel="Huỷ" />
      <View className="mx-4 flex-row items-center">
        <View className="absolute left-3.5 z-10">
          <Search color={colors["text-muted"]} size={18} />
        </View>
        <Input
          accessibilityLabel="Tìm món"
          placeholder="Tìm món, gõ không dấu cũng được"
          value={query}
          onChangeText={setQuery}
          className="flex-1 pl-10"
          autoCorrect={false}
        />
      </View>
      <ScrollView className="mt-2 flex-1" contentContainerClassName="px-4 pb-6" keyboardShouldPersistTaps="handled">
        {!foods ? (
          <View accessible accessibilityLabel="Đang tải" className="gap-3 pt-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </View>
        ) : shown.length === 0 ? (
          <Text className="py-6 text-center text-sm text-text-muted">
            Không có món nào khớp. Thử tên ngắn hơn, hoặc chọn món gần giống.
          </Text>
        ) : (
          shown.map((food) => (
            <Pressable
              key={food.id}
              accessibilityRole="button"
              accessibilityLabel={`${food.nameVi}, ${food.portionLabel}, ${formatNumber(food.kcal)} calo`}
              onPress={() => onPick(food)}
              className="flex-row items-center gap-3 border-b border-border py-3"
            >
              <View className="min-w-0 flex-1">
                <Text className="text-base text-text">{food.nameVi}</Text>
                <Text className="text-xs text-text-muted">{food.portionLabel}</Text>
              </View>
              <Text className="text-[13px] text-text-muted">{formatNumber(food.kcal)} calo</Text>
              <ChevronRight color={colors["text-muted"]} size={16} />
            </Pressable>
          ))
        )}
      </ScrollView>
    </Sheet>
  )
}
