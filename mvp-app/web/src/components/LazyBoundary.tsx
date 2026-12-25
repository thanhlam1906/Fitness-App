import { Component, type ReactNode } from "react"
import { CloudOff } from "lucide-react"
import { StatusBlock } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"

/**
 * Bọc các màn có gói mã tải riêng. Tải hỏng (mất mạng, hoặc trang mở từ trước lần triển khai nên tên gói cũ đã hết) thì
 * báo kèm nút tải lại, không để cả app trắng. Phải tải lại trang: React.lazy nhớ luôn lần hỏng, vẽ lại không thử lại.
 *
 * Cố ý không có Suspense: khung chờ của Suspense đã hiện thì React giữ nó ít nhất 300 ms, dù gói lấy từ cache về sau
 * 5 ms. Không có Suspense thì màn cũ đứng yên tới khi gói về rồi thay thẳng (router đổi màn bằng startTransition).
 * Riêng lúc đăng xuất, màn cũ bị gỡ trước khi sang màn đăng nhập: main.tsx tải sẵn gói đó.
 */
export class LazyBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto max-w-[430px] p-5">
        <StatusBlock icon={CloudOff} tone="danger" title="Không mở được màn này" detail="Kiểm tra mạng rồi tải lại trang.">
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Tải lại trang
          </Button>
        </StatusBlock>
      </div>
    )
  }
}
