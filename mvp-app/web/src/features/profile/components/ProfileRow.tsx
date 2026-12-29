import type { ReactNode } from "react"
import { ChevronRight } from "lucide-react"
import { Sheet } from "@/components/ui/sheet"
import { IconText } from "@/components/StatusViews"
import { cn } from "@/lib/cn"

const ROW = "flex min-h-12 w-full items-center gap-2.5 py-2.5 pr-3 pl-3.5 text-left text-title"

/**
 * Một dòng của màn Hồ sơ (mockup màn 3): tên bên trái, giá trị chữ mờ bên phải, mũi tên. Không có onPress là dòng chỉ
 * đọc (Mỡ cơ thể): không mũi tên, chừa chỗ để giá trị vẫn thẳng cột với các dòng khác.
 */
export function ProfileRow({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const body = (
    <>
      <span className="flex-none">{label}</span>
      {/* Thiết bị, Không ăn dài thì xuống dòng chia đều, không cắt chữ. */}
      <span className="num min-w-0 flex-1 text-right leading-[1.35] text-balance text-[var(--color-text-muted)]">
        {value}
      </span>
      {onPress ? (
        <ChevronRight aria-hidden className="size-4 flex-none text-[var(--color-text-muted)]" />
      ) : (
        <span aria-hidden className="w-4 flex-none" />
      )}
    </>
  )
  if (!onPress) return <div className={ROW}>{body}</div>
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        ROW,
        "hover:bg-[var(--color-surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)]",
      )}
    >
      {body}
    </button>
  )
}

/** Tấm sửa của một dòng: tiêu đề là tên dòng, lỗi lưu hiện ngay trong tấm vì trang phía sau đang bị che. */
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
      <div className="overflow-y-auto px-5 pb-6">
        <h2 className="mb-4 text-lg font-extrabold">{title}</h2>
        {children}
        {error && <IconText className="mt-3">Lưu thất bại: {error.message}</IconText>}
      </div>
    </Sheet>
  )
}
