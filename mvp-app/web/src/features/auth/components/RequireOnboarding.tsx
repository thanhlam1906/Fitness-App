import type { ReactNode } from "react"
import { Navigate, useLocation } from "react-router"
import { useProfile } from "@/features/profile/api/useProfile"
import { useAuth } from "./AuthContext"
import { shouldResumeOnboarding } from "@/features/auth/utils/onboardingGate"

/**
 * Bọc các màn sau đăng nhập: onboarding còn dở thì về đúng bước dở (onboardingGate.ts). Không chờ hồ sơ rồi mới vẽ:
 * gần như ai mở app cũng đã xong onboarding, chờ thì dữ liệu của mọi màn phải xếp hàng sau /me/profile.
 */
export function RequireOnboarding({ children }: { children: ReactNode }) {
  const { role } = useAuth()
  const { pathname } = useLocation()
  // Admin không có hồ sơ tập: không gọi /me/profile cho họ.
  const profile = useProfile(role !== "ADMIN")

  if (shouldResumeOnboarding(role, profile.data?.onboardingStep, pathname)) {
    return <Navigate to="/onboarding" replace />
  }
  return <>{children}</>
}
