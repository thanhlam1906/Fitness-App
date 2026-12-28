import { useEffect, useLayoutEffect, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { CalendarDays, Settings, Utensils } from "lucide-react"
import { AssistantTabIcon } from "@/components/AssistantMark"
import { NavLink, useLocation } from "react-router"
import { cn } from "@/lib/cn"
import { prefetchAllTabs } from "@/components/tabData"
import { SHEET_FOCUS } from "@/components/ui/sheet"

/**
 * Bản user là màn điện thoại (design dựng trong khung 402×874), nên nội dung
 * chạy một cột hẹp căn giữa kể cả trên màn hình rộng.
 */
// Nhãn tối đa 2 chữ để các tab vừa một hàng trên khung 402px; icon gánh phần
// nhận diện, chữ chỉ để khỏi phải đoán icon. Chấm form nằm trong Trợ lý (design-cham-form-chat-v1), Thực đơn
// giữa Lịch và Trợ lý (design-thuc-don-v1 §7).
const TABS = [
  { to: "/schedule", label: "Lịch", Icon: CalendarDays },
  { to: "/meals", label: "Thực đơn", Icon: Utensils },
  { to: "/assistant", label: "Trợ lý", Icon: AssistantTabIcon },
  { to: "/settings", label: "Cài đặt", Icon: Settings },
]

export function UserShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  // Các luồng (onboarding, buổi tập, gửi clip) có nút hành động riêng ở đáy màn —
  // design không vẽ thanh tab ở đó và chồng hai thứ lên nhau thì bấm nhầm.
  const showTabs = TABS.some((tab) => tab.to === pathname)
  const queryClient = useQueryClient()

  // Sang màn khác thì về đầu trang: trình duyệt giữ chỗ cuộn của màn trước, nên mở màn chi tiết chương trình từ danh
  // sách đã cuộn thì thấy ngay giữa màn, mất nút lùi và tên chương trình (ui-verifier bắt 12-28).
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // Màn đang mở tải xong đã rồi mới lấy sẵn các tab còn lại, không giành mạng với nó. Mỗi lần vào màn có tab chỉ lấy một
  // lượt: lời gọi nào hỏng (404 khi chưa có chương trình) thì thôi, không gọi đi gọi lại.
  useEffect(() => {
    if (!showTabs) return
    const timer = setInterval(() => {
      if (queryClient.isFetching() > 0) return
      clearInterval(timer)
      prefetchAllTabs(queryClient)
    }, 200)
    return () => clearInterval(timer)
  }, [showTabs, queryClient])

  return (
    <div className="group min-h-screen bg-[var(--color-bg)]">
      <div className={cn("mx-auto w-full max-w-[430px] px-5 pt-8", showTabs ? "pb-28" : "pb-11")}>
        {children}
      </div>
      {showTabs && (
        // Đang gõ trên điện thoại thì ẩn thanh tab như app gốc: iOS Safari đẩy nó lên đậu trên
        // bàn phím, chiếm chỗ của ô nhập.
        <nav className="fixed inset-x-0 bottom-0 border-t border-[var(--color-border)] bg-[var(--color-surface)] pointer-coarse:group-has-[input:focus]:hidden">
          <div className="mx-auto flex max-w-[430px]">
            {TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  cn(
                    "flex flex-1 flex-col items-center gap-1 rounded-[var(--radius-sm)] py-2.5 text-2xs font-semibold",
                    isActive ? "text-[var(--color-accent)]" : "text-[var(--color-text-muted)]",
                    // Cùng kiểu viền focus với nút: viền mặc định của trình duyệt lạc tông.
                    SHEET_FOCUS,
                  )
                }
              >
                <tab.Icon className="size-5" aria-hidden />
                {tab.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  )
}

/**
 * Màn luồng (onboarding, chọn chương trình, gửi clip, kết buổi): design đẩy
 * nút hành động xuống đáy khung. 76px là pt-8 + pb-11 của cột trên.
 */
export function FlowScreen({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[calc(100dvh-76px)] flex-col">{children}</div>
}
