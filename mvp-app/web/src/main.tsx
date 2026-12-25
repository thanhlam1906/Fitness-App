import { StrictMode } from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ApiError } from "@/api/client"
import { AuthProvider } from "@/features/auth/components/AuthContext"
import { getStoredSession } from "@/features/auth/utils/tokenStorage"
import { profileQuery } from "@/features/profile/api/useProfile"
import { prefetchTab } from "@/components/tabData"
import { App } from "@/App"
import "@/styles/index.css"

// Phông chữ không chặn lần vẽ đầu (index.html): chữ hiện ngay bằng phông có sẵn trên máy rồi đổi sang Archivo.
document.querySelector<HTMLLinkElement>("#phong-chu")!.rel = "stylesheet"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Chuyển qua lại giữa các màn không tải lại dữ liệu vừa có (lịch 60 KB mỗi lần). Mutation tự làm mới thứ nó đổi.
      staleTime: 30_000,
      // Quay lại một màn đã xem trong giờ qua thì thấy ngay dữ liệu cũ, bản mới thay vào khi tải xong. Mặc định 5 phút:
      // hỏi trợ lý một lúc rồi về Lịch là phải nhìn khung chờ. Đăng xuất xoá hết (AuthContext).
      gcTime: 60 * 60_000,
      // 4xx là câu trả lời chắc chắn của server (thiếu quyền, không có, dữ liệu sai): thử lại vẫn thế, chỉ bắt
      // người dùng chờ thêm vài giây mới thấy lỗi. Chỉ thử lại lỗi mạng và 5xx.
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 3,
    },
  },
})

// Gọi ngay thứ màn đầu tiên cần, song song với lần vẽ đầu, không đợi React vẽ xong khung chờ mới gọi: khách cần gói
// đăng nhập và đăng ký, admin cần gói quản trị, người tập cần hồ sơ và dữ liệu của tab đang mở.
const session = getStoredSession()
if (!session) {
  void import("@/features/auth/pages/LoginPage")
  void import("@/features/auth/pages/RegisterPage")
} else if (session.role === "ADMIN") {
  void import("@/features/admin/components/AdminApp")
} else {
  void queryClient.prefetchQuery(profileQuery)
  prefetchTab(queryClient, window.location.pathname)
}

// flushSync: các lời gọi dữ liệu của màn (chạy trong useEffect) được gửi ngay khi dựng xong. Dựng kiểu thường thì React
// đợi trình duyệt vẽ khung chờ ra màn hình rồi mới chạy chúng, trên máy yếu trễ thêm 50–200 ms.
flushSync(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  ),
)

// Đăng xuất hay hết phiên là gỡ màn cũ ngay (RequireAuth), gói đăng nhập phải có sẵn, không thì trắng màn tới khi nó về.
// Đợi 3 giây để không tranh đường truyền với màn đầu tiên. Lỗi mạng thì thôi: lúc cần, React.lazy tự tải lại.
if (session) setTimeout(() => void import("@/features/auth/pages/LoginPage").catch(() => {}), 3000)
