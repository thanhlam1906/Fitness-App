import type { ComponentType, ReactNode } from "react"
import { Text, View } from "react-native"
import { Camera, Image as ImageIcon, MessageCircle } from "lucide-react-native"
import { SettingsSubLayout } from "~/features/profile/components/SettingsSubLayout"
import { useColors } from "~/lib/theme"

/**
 * Cài đặt › Dữ liệu & quyền riêng tư — bản mobile của PrivacyPage web. Chỉ nói điều app THẬT SỰ làm. Viết ngắn hơn web:
 * mỗi thứ một dòng, chỉ gửi đi đâu và giữ hay xoá (người dùng chốt 12-25).
 */
export default function PrivacyScreen() {
  return (
    <SettingsSubLayout title="Dữ liệu & quyền riêng tư">
      <View className="mt-4 gap-2.5">
        <Card Icon={Camera} title="Video chấm form">
          Máy chấm, không ai xem. <Text className="font-semibold text-text">Xoá ngay sau khi chấm</Text>.
        </Card>
        <Card Icon={ImageIcon} title="Ảnh món ăn">
          Gửi tới OpenAI để nhận ra món. <Text className="font-semibold text-text">App không lưu ảnh</Text>.
        </Card>
        <Card Icon={MessageCircle} title="Trò chuyện với trợ lý">
          Lưu <Text className="font-semibold text-text">trên máy chủ</Text>, xoá là mất hẳn. Góp ý đã gửi thì giữ lại.
        </Card>
      </View>
    </SettingsSubLayout>
  )
}

function Card({
  Icon,
  title,
  children,
}: {
  Icon: ComponentType<{ color: string; size?: number }>
  title: string
  children: ReactNode
}) {
  const colors = useColors()
  return (
    <View className="rounded-md border border-border bg-surface p-3.5">
      <View className="flex-row items-center gap-2">
        <Icon size={18} color={colors.accent} />
        <Text className="text-[15px] font-bold text-text">{title}</Text>
      </View>
      <Text className="mt-1.5 text-[13px] leading-5 text-text-muted">{children}</Text>
    </View>
  )
}
