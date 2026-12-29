import type { ReactNode } from "react"
import { Text, View } from "react-native"
import { cn } from "@/lib/cn"

/**
 * Mỗi thông tin một thẻ nhỏ nền xám, thay cho một dòng ghép bằng dấu chấm (người dùng chốt bỏ hẳn kiểu
 * "a · b · c", 12-28). Bản mobile của components/Tags.tsx web.
 */
export function Tags({ items, className }: { items: ReactNode[]; className?: string }) {
  const shown = items.filter((it) => it !== false && it != null && it !== "")
  return (
    <View className={cn("flex-row flex-wrap gap-1", className)}>
      {shown.map((it, i) => (
        <View key={i} className="rounded-sm bg-surface-2 px-1.5 py-px">
          <Text className="text-[11px] text-text-muted" style={{ fontVariant: ["tabular-nums"] }}>
            {it}
          </Text>
        </View>
      ))}
    </View>
  )
}
