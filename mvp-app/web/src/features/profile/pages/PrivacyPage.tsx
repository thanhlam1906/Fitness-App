import type { ComponentType, ReactNode } from "react"
import { Image as ImageIcon, MessageCircle, Trash2 } from "lucide-react"
import { SettingsSubLayout } from "@/features/profile/components/SettingsSubLayout"

/**
 * Cài đặt › Dữ liệu & quyền riêng tư. Chỉ nói điều app THẬT SỰ làm (bất biến: clip xoá ngay sau khi chấm). Cuộc trò
 * chuyện trợ lý lưu trên máy chủ, xoá từng cuộc ở danh sách trong màn Trợ lý.
 */
export function PrivacyPage() {
  return (
    <SettingsSubLayout title="Dữ liệu & quyền riêng tư">
      <Card Icon={Trash2} title="Video bạn gửi">
        Video bị <b className="font-semibold text-[var(--color-text)]">xoá ngay sau khi chấm</b>, kể cả khi chấm lỗi.
        Không ai tải lại được, kể cả quản trị viên.
      </Card>
      <Card Icon={ImageIcon} title="Ảnh món ăn">
        Ảnh được gửi tới OpenAI để nhận ra món, <b className="font-semibold text-[var(--color-text)]">app không lưu ảnh</b>.
        Cuộc trò chuyện chỉ ghi là bạn đã gửi một ảnh.
      </Card>
      <Card Icon={MessageCircle} title="Trợ lý">
        Cuộc trò chuyện lưu <b className="font-semibold text-[var(--color-text)]">trên máy chủ</b>. Xoá một cuộc là
        xoá hẳn câu hỏi và câu trả lời đó, bấm thùng rác ở danh sách cuộc trò chuyện trong màn Trợ lý. Góp ý bạn đã
        gửi được giữ để cải thiện trợ lý.
      </Card>
    </SettingsSubLayout>
  )
}

function Card({
  Icon,
  title,
  children,
}: {
  Icon: ComponentType<{ className?: string }>
  title: string
  children: ReactNode
}) {
  return (
    <section className="mt-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 first-of-type:mt-4">
      <h2 className="flex items-center gap-2 text-title font-bold">
        <Icon className="size-[18px] text-[var(--color-accent)]" aria-hidden />
        {title}
      </h2>
      <div className="mt-1.5 text-meta leading-relaxed text-[var(--color-text-muted)]">{children}</div>
    </section>
  )
}
