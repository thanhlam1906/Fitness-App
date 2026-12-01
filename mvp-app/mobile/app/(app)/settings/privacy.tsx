import type { ComponentType, ReactNode } from "react"
import { Text, View } from "react-native"
import { Camera, Image as ImageIcon, MessageCircle, Trash2 } from "lucide-react-native"
import { SettingsSubLayout } from "~/features/profile/components/SettingsSubLayout"
import { colors } from "~/theme"

/**
 * Cài đặt › Dữ liệu & quyền riêng tư — bản mobile của PrivacyPage web. Chỉ nói điều app THẬT SỰ làm. Cuộc trò chuyện
 * trợ lý lưu trên máy chủ, xoá từng cuộc ở danh sách trong màn Trợ lý.
 */
export default function PrivacyScreen() {
  return (
    <SettingsSubLayout title="Dữ liệu & quyền riêng tư">
      <View className="mt-4 gap-2.5">
        <Card Icon={Camera} title="Chấm form">
          Video chỉ gửi đi khi bạn <Text className="font-semibold text-text">tích đồng ý</Text> ở thẻ chấm form trong
          Trợ lý. Máy phân tích, không ai xem video.
        </Card>
        <Card Icon={Trash2} title="Video bạn gửi">
          Video bị <Text className="font-semibold text-text">xoá ngay sau khi chấm</Text>, kể cả khi chấm lỗi. Không ai
          tải lại được, kể cả quản trị viên.
        </Card>
        <Card Icon={ImageIcon} title="Ảnh món ăn">
          Ảnh được gửi tới OpenAI để nhận ra món, <Text className="font-semibold text-text">app không lưu ảnh</Text>.
          Cuộc trò chuyện chỉ ghi là bạn đã gửi một ảnh.
        </Card>
        <Card Icon={MessageCircle} title="Trợ lý">
          Cuộc trò chuyện lưu <Text className="font-semibold text-text">trên máy chủ</Text>. Xoá một cuộc là xoá hẳn câu
          hỏi và câu trả lời đó, bấm thùng rác ở danh sách cuộc trò chuyện trong màn Trợ lý. Góp ý bạn đã gửi được giữ để
          cải thiện trợ lý.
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
