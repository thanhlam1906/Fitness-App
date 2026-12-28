import type { ReactNode } from "react"
import { cn } from "@/lib/cn"

/**
 * Mỗi thông tin một thẻ nhỏ nền xám, thay cho một dòng ghép bằng dấu chấm (người dùng chốt bỏ hẳn kiểu
 * "a · b · c", 12-28). Cỡ chữ theo chỗ đặt. Dùng ở Cài đặt và các danh sách của trang quản trị.
 */
export function Tags({ items, className }: { items: ReactNode[]; className?: string }) {
  const shown = items.filter((it) => it !== false && it != null && it !== "")
  return (
    <span className={cn("num flex flex-wrap gap-1", className)}>
      {shown.map((it, i) => (
        <span key={i} className="rounded-[var(--radius-sm)] bg-[var(--color-surface-2)] px-1.5 py-px whitespace-nowrap">
          {it}
        </span>
      ))}
    </span>
  )
}
