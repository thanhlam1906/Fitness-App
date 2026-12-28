import type { ReactNode } from "react"

/** Nhãn viền mảnh trên khối nền đậm (màn Lịch, màn xong buổi): thay kiểu "Hôm nay · Thứ hai 28/12" ghép bằng dấu chấm. */
export function HeroTag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-[var(--hero-muted)] px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap">
      {children}
    </span>
  )
}
