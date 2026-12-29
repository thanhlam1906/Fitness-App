import { Redirect, Stack, usePathname } from "expo-router"
import { Text, View } from "react-native"
import { shouldResumeOnboarding } from "@/features/auth/utils/onboardingGate"
import { useAuth } from "~/features/auth/components/AuthContext"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { useProfile } from "~/features/profile/api/useProfile"
import { useColors } from "~/lib/theme"

/** Bọc mọi màn sau đăng nhập — RequireAuth + RequireOnboarding của web gộp lại. */
export default function AppLayout() {
  const colors = useColors()
  const { isAuthenticated, role, logout } = useAuth()
  const pathname = usePathname()
  // Admin không có hồ sơ tập: không gọi /me/profile cho họ.
  const profile = useProfile(isAuthenticated && role !== "ADMIN")

  if (!isAuthenticated) return <Redirect href="/login" />
  // Mobile không có trang quản trị (doc/design-mobile-v1.md §1).
  if (role === "ADMIN")
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-bg p-6">
        <Text className="text-center text-base text-text">Tài khoản quản trị dùng bản web.</Text>
        <Button variant="secondary" onPress={logout}>
          Đăng xuất
        </Button>
      </View>
    )
  // Chỉ chờ lần tải đầu. Hồ sơ đã lỗi mà màn khác (Cài đặt) gọi lại thì React Query đưa về "đang tải": gỡ cả bộ tab
  // giữa lúc chuyển tab làm Android văng app (12-29, mất mạng rồi mở Cài đặt).
  if (profile.isLoading && profile.errorUpdateCount === 0)
    return (
      <View accessible accessibilityLabel="Đang tải" className="flex-1 gap-4 bg-bg p-5 pt-20">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </View>
    )
  if (shouldResumeOnboarding(role, profile.data?.onboardingStep, pathname)) {
    return <Redirect href="/onboarding" />
  }
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
}
