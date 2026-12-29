import { useEffect, useRef, useState } from "react"
import { FlatList, Pressable, Text, View } from "react-native"
import { ChevronRight, Search } from "lucide-react-native"
import { formatNumber } from "@/lib/format"
import { filterFoods } from "@/lib/food"
import { Input } from "~/components/ui/Input"
import { Sheet, SheetHeader } from "~/components/ui/Sheet"
import { Skeleton } from "~/components/ui/Skeleton"
import { useColors } from "~/lib/theme"

type PickableFood = { id: string; nameVi: string; portionLabel: string; kcal: number }

/**
 * Bản mobile của web/src/components/FoodPicker.tsx: khung tìm món dùng ở tab Thực đơn và nút "Đổi"/"Chọn món" của thẻ
 * trợ lý. Chỉ chọn được món trong danh sách admin quản lý. Khác web: cuộn hết được danh sách, không dừng ở món thứ 50.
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
  const colors = useColors()
  const [query, setQuery] = useState("")
  const listRef = useRef<FlatList<T>>(null)
  // Gõ tìm thì về đầu danh sách. Không dựng lại cả danh sách bằng key như trước: mỗi phím gõ là dựng lại từ đầu.
  useEffect(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }), [query])

  return (
    <Sheet open={open} onClose={onClose} label={title} className="h-[80%]">
      <SheetHeader title={title} onCancel={onClose} cancelLabel="Huỷ" />
      <View className="mx-4 flex-row items-center">
        <View className="absolute left-3.5 z-10">
          <Search color={colors["text-muted"]} size={18} />
        </View>
        <Input
          accessibilityLabel="Tìm món"
          placeholder="Tìm món"
          value={query}
          onChangeText={setQuery}
          className="flex-1 pl-10"
          autoCorrect={false}
        />
      </View>
      {!foods ? (
        <View accessible accessibilityLabel="Đang tải" className="mt-2 flex-1 gap-3 px-4 pt-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </View>
      ) : (
        <FlatList
          ref={listRef}
          className="mt-2 flex-1"
          // Mặc định FlatList dựng tiếp khoảng 10 màn phía dưới ngay khi mở, chạm vào món phải chờ. Dòng món không có ảnh
          // nên giữ ít màn hơn ExercisePicker (7).
          initialNumToRender={12}
          windowSize={5}
          contentContainerClassName="px-4 pb-6"
          keyboardShouldPersistTaps="handled"
          data={filterFoods(foods, query)}
          keyExtractor={(food) => food.id}
          ListEmptyComponent={
            <Text className="py-6 text-center text-sm text-text-muted">Không có món nào khớp.</Text>
          }
          renderItem={({ item: food }) => (
            <Pressable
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
          )}
        />
      )}
    </Sheet>
  )
}
