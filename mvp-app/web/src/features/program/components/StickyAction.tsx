import type { ReactNode } from "react"

/**
 * Nút chính ghim đáy màn chi tiết và màn xếp lịch (doc/mockup-chon-chuong-trinh, duyệt 12-28): màn dài cỡ nào nút
 * vẫn trong tầm tay. Nền mờ dần lên trên để nội dung cuộn qua không bị cắt ngang.
 */
export function StickyAction({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-5 mt-auto bg-[linear-gradient(to_top,var(--color-bg)_72%,transparent)] px-5 pt-6 pb-6">
      {children}
    </div>
  )
}
