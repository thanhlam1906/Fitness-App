import "../global.css"
import { useEffect, useState } from "react"
import { AppState } from "react-native"
import { Stack } from "expo-router"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query"
import { onLoggedOut } from "~/api/client"
import { AuthProvider } from "~/features/auth/components/AuthContext"
import { getStoredSession, hydrate } from "~/features/auth/utils/tokenStorage"
import { hydrateCurrentThread, setCurrentThread } from "~/features/assistant/utils/currentThread"
import { prefetchFirstScreen } from "~/components/tabData"
import { hydrateTheme, ThemeRoot, useColors, useTheme } from "~/lib/theme"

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

// Mở app thì giữ màn biểu tượng của hệ thống tới khi Lịch có dữ liệu, thay cho khung chờ (người dùng 12-26).
void SplashScreen.preventAutoHideAsync()
// Mạng chậm thì thôi giữ: quá mốc này là vào app với khung chờ như cũ, không đứng mãi ở biểu tượng (fetch của Expo
// không có giới hạn thời gian, mạng treo là treo luôn).
const SPLASH_MAX_MS = 4000

export default function RootLayout() {
  // Chưa nạp xong token mà dựng guard thì người đã đăng nhập bị đá về /login một nhịp.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    Promise.all([hydrate(), hydrateCurrentThread(), hydrateTheme()]).finally(async () => {
      const session = getStoredSession()
      if (session && session.role !== "ADMIN") {
        // Hết phiên lúc còn màn biểu tượng thì thôi chờ: hồ sơ thử lại lỗi 401 mấy lượt là đứng đủ 4 giây.
        let unsubscribe = () => {}
        const loggedOut = new Promise<void>((resolve) => {
          unsubscribe = onLoggedOut(resolve)
        })
        await Promise.race([
          prefetchFirstScreen(queryClient),
          loggedOut,
          new Promise((resolve) => setTimeout(resolve, SPLASH_MAX_MS)),
        ])
        unsubscribe()
        // AuthProvider chưa dựng nên không nghe được lần hết phiên này: dọn thay nó như onLoggedOut ở AuthContext.
        // Không dọn thì người đăng nhập sau trên máy này mở trúng cuộc trò chuyện của người trước (code-reviewer 12-26).
        if (!getStoredSession()) {
          setCurrentThread(null)
          queryClient.clear() // huỷ luôn các lượt thử lại của hồ sơ
        }
      }
      setReady(true)
    })
  }, [])
  useEffect(() => {
    if (ready) SplashScreen.hide()
  }, [ready])
  if (!ready) return null

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeRoot>
          <ThemedStack />
        </ThemeRoot>
      </AuthProvider>
    </QueryClientProvider>
  )
}

function ThemedStack() {
  const colors = useColors()
  const theme = useTheme()
  return (
    <>
      <StatusBar style={theme === "toi" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </>
  )
}
