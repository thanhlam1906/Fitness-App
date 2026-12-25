import "../global.css"
import { useEffect, useState } from "react"
import { AppState } from "react-native"
import { Stack } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query"
import { AuthProvider } from "~/features/auth/components/AuthContext"
import { getStoredSession, hydrate } from "~/features/auth/utils/tokenStorage"
import { hydrateCurrentThread } from "~/features/assistant/utils/currentThread"
import { prefetchFirstScreen } from "~/components/tabData"
import { colors } from "~/theme"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Như web: mở màn mới không tải lại dữ liệu vừa có (lịch 60 KB mỗi lần). Mutation tự làm mới thứ nó đổi.
      staleTime: 30_000,
      // Mở lại một màn đã xem trong giờ qua thì thấy ngay dữ liệu cũ, bản mới thay vào khi tải xong. Mặc định 5 phút.
      gcTime: 60 * 60_000,
      // Bằng mặc định của useQuery, vẫn phải khai: tải trước (prefetchQuery) mà không thấy khai thì không thử lại lần
      // nào, sóng chớp một nhịp lúc mở app là hồ sơ thành lỗi.
      retry: 3,
    },
  },
})

// React Query chỉ tự biết "trang được nhìn lại" trên trình duyệt. Trên điện thoại nối với AppState:
// mở app lên lại thì tải lại dữ liệu cũ, như web tải lại khi quay về tab (code-reviewer 10-02 #1).
focusManager.setEventListener((onFocus) => {
  const sub = AppState.addEventListener("change", (state) => onFocus(state === "active"))
  return () => sub.remove()
})

export default function RootLayout() {
  // Chưa nạp xong token mà dựng guard thì người đã đăng nhập bị đá về /login một nhịp.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    Promise.all([hydrate(), hydrateCurrentThread()]).finally(() => {
      const session = getStoredSession()
      if (session && session.role !== "ADMIN") prefetchFirstScreen(queryClient)
      setReady(true)
    })
  }, [])
  if (!ready) return null

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
      </AuthProvider>
    </QueryClientProvider>
  )
}
