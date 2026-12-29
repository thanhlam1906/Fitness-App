import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { ChevronRight, Pencil } from "lucide-react-native"
import type { MealDay, Totals } from "@/features/nutrition/types"
import { formatNumber } from "@/lib/format"
import { TargetSheet } from "~/features/nutrition/components/TargetSheet"
import { useColors } from "~/lib/theme"

const MACROS: { key: keyof Totals; label: string }[] = [
  { key: "proteinG", label: "Đạm" },
  { key: "carbG", label: "Tinh bột" },
  { key: "fatG", label: "Béo" },
]

/**
 * Bản mobile của TotalsPanel web: Dự kiến cả ngày và Đã ăn so với mức nên ăn. Như web: bỏ chữ "còn N", dòng
 * "Tính từ…" và nút "Góp ý này sai?" (người dùng góp ý UI 12-02, decisions 12-02). Bấm chỗ nào trên khung cũng mở tấm
 * sửa mức ăn (design-dinh-duong-v1 §7.2); lối "Điền hồ sơ" bên trong vẫn bấm riêng được. Khác web: web phủ một nút lên
 * khung; RN không cho chạm xuyên qua chữ xuống nút nằm dưới, nên khung là chỗ bấm nhưng tắt với trình đọc màn hình (để
 * nó đọc từng số và tới được "Điền hồ sơ"), còn nút bút là nút "Sửa mức ăn" riêng cho trình đọc màn hình.
 */
export function TotalsPanel({ day }: { day: MealDay }) {
  const colors = useColors()
  const router = useRouter()
  const { planned, eaten, target } = day
  const pct = (v: number) => (target ? Math.min(100, (v / target.kcal) * 100) : 0)
  const [editing, setEditing] = useState(false)

  return (
    <>
      <Pressable
        accessible={false}
        onPress={() => setEditing(true)}
        className="rounded-[14px] border border-border bg-surface p-3.5 active:opacity-80"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sửa mức ăn"
          onPress={() => setEditing(true)}
          className="absolute top-2.5 right-2.5 z-10 h-[34px] w-[34px] items-center justify-center rounded-full bg-surface-2"
        >
          <Pencil color={colors["text-muted"]} size={16} />
        </Pressable>
        <Text className="text-[13px] text-text-muted">Dự kiến cả ngày</Text>
        <View className="mt-0.5 flex-row items-baseline gap-1.5">
          <Text className="text-[28px] font-extrabold text-text">{formatNumber(planned.kcal)}</Text>
          <Text className="text-[15px] text-text-muted">
            {target ? `/ ${formatNumber(target.kcal)} calo` : "calo"}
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
        {!target && (
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push("/settings/profile")}
            className="mt-2.5 min-h-11 flex-row items-center gap-2.5 rounded-[10px] bg-surface-2 px-3"
          >
            <Text className="flex-1 text-[13px] font-semibold text-accent">Điền hồ sơ để biết mức nên ăn</Text>
            <ChevronRight color={colors.accent} size={16} />
          </Pressable>
        )}
      </Pressable>
      {/* Ngoài khung bấm: chạm vào chỗ trống trong tấm không được tính là bấm khung. Chỉ dựng khi mở: tấm gọi
          /nutrition/settings, mở Thực đơn mà không sửa mức thì khỏi tốn lượt gọi đó. */}
      {editing && <TargetSheet open onClose={() => setEditing(false)} />}
    </>
  )
}
