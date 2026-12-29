import type { ReactNode } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import { ChevronRight } from "lucide-react-native"
import { SectionTitle } from "~/components/SectionTitle"
import { IconText } from "~/components/StatusViews"
import { Sheet } from "~/components/ui/Sheet"
import { useColors } from "~/lib/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Nhóm dòng có tiêu đề, cùng kiểu Group của màn Cài đặt. Khác web: Group mobile nằm trong file route của expo-router
 * nên không nhập ra được, chép lại ở đây.
 */
export function ProfileGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="mt-6">
      <SectionTitle accessibilityRole="header">{title}</SectionTitle>
      <View className="mt-2 overflow-hidden rounded-md border border-border bg-surface">{children}</View>
    </View>
  )
}

/** Bản mobile của ProfileRow web: không có onPress là dòng chỉ đọc (Mỡ cơ thể), không mũi tên. */
export function ProfileRow({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const colors = useColors()
  const body = (
    <>
      <Text className="text-[15px] text-text">{label}</Text>
      {/* Thiết bị, Không ăn dài thì xuống dòng, tối đa hai dòng. */}
      <Text className="flex-1 text-right text-[15px] leading-5 text-text-muted" numberOfLines={2} style={NUM}>
        {value}
      </Text>
      {onPress ? <ChevronRight size={16} color={colors["text-muted"]} /> : <View className="w-4" />}
    </>
  )
  // Đường kẻ giữa các dòng: viền trên cho mọi dòng, dòng đầu bị khung bo che (divide-y của web), như Row ở Cài đặt.
  const row = "-mt-px min-h-12 flex-row items-center gap-2.5 border-t border-border py-2.5 pr-3 pl-3.5"
  if (!onPress) return <View className={row}>{body}</View>
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={`${row} active:bg-surface-2`}>
      {body}
    </Pressable>
  )
}

/** Tấm sửa của một dòng: tiêu đề là tên dòng, lỗi lưu hiện ngay trong tấm. */
export function EditSheet({
  title,
  open,
  onClose,
  error,
  children,
}: {
  title: string
  open: boolean
  onClose: () => void
  error?: Error | null
  children: ReactNode
}) {
  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-5 pb-6">
        <Text className="mb-4 text-xl font-extrabold text-text">{title}</Text>
        {children}
        {error && <IconText className="mt-3">Lưu thất bại: {error.message}</IconText>}
      </ScrollView>
    </Sheet>
  )
}
