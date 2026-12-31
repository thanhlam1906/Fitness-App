import { lazy } from "react"
import { Navigate, Route, Routes } from "react-router"
import { AppShell } from "@/components/AppShell"
import { LazyBoundary } from "@/components/LazyBoundary"
import { useAuth } from "@/features/auth/components/AuthContext"
import { RequireAuth } from "@/features/auth/components/RequireAuth"
import { RequireOnboarding } from "@/features/auth/components/RequireOnboarding"
import { homePath } from "@/features/auth/utils/homePath"
import { AssistantPage } from "@/features/assistant/pages/AssistantPage"
import { MealsPage } from "@/features/nutrition/pages/MealsPage"
import { OnboardingPage } from "@/features/onboarding/pages/OnboardingPage"
import { ProgramDetailPage } from "@/features/program/pages/ProgramDetailPage"
import { ProgramSelectionPage } from "@/features/program/pages/ProgramSelectionPage"
import { ProgramStartPage } from "@/features/program/pages/ProgramStartPage"
import { AboutPage } from "@/features/profile/pages/AboutPage"
import { PrivacyPage } from "@/features/profile/pages/PrivacyPage"
import { ProfilePage } from "@/features/profile/pages/ProfilePage"
import { ProgressPage } from "@/features/profile/pages/ProgressPage"
import { SettingsPage } from "@/features/profile/pages/SettingsPage"
import { WeightHistoryPage } from "@/features/profile/pages/WeightHistoryPage"
import { MySchedulePage } from "@/features/schedule/pages/MySchedulePage"
import { MyProgramPage } from "@/features/schedule/pages/MyProgramPage"
import { SchedulePage } from "@/features/schedule/pages/SchedulePage"
import { StretchPage } from "@/features/stretch/pages/StretchPage"
import { FinishSessionPage } from "@/features/workout/pages/FinishSessionPage"
import { WorkoutPage } from "@/features/workout/pages/WorkoutPage"

// Ba trang có form kéo theo zod và react-hook-form, người đã đăng nhập gần như không mở: tải lúc cần, không bắt mọi lần
// mở app phải tải và chạy chúng. Khu quản trị cũng vậy (AppShell).
const LoginPage = lazy(() => import("@/features/auth/pages/LoginPage").then((m) => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => import("@/features/auth/pages/RegisterPage").then((m) => ({ default: m.RegisterPage })))
const ChangePasswordPage = lazy(() =>
  import("@/features/auth/pages/ChangePasswordPage").then((m) => ({ default: m.ChangePasswordPage })),
)

function HomeRedirect() {
  const { role } = useAuth()
  return <Navigate to={homePath(role)} replace />
}

/** 12 màn của concept-frontend-v1.md §4. Một app React, phân quyền theo role (P6). */
export function App() {
  return (
    <LazyBoundary>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/*"
          element={
            <RequireAuth>
              <RequireOnboarding>
                <AppShell>
                  <Routes>
                    {/* Lịch tuần là màn chính của người tập, Tổng quan là màn chính của admin. */}
                    <Route path="/" element={<HomeRedirect />} />
                    <Route path="/onboarding" element={<OnboardingPage />} />
                    <Route path="/program" element={<ProgramSelectionPage />} />
                    <Route path="/program/:slug" element={<ProgramDetailPage />} />
                    <Route path="/program/:slug/xep-lich" element={<ProgramStartPage />} />
                    <Route path="/schedule" element={<SchedulePage />} />
                    <Route path="/stretch/:date" element={<StretchPage />} />
                    <Route path="/meals" element={<MealsPage />} />
                    <Route path="/assistant" element={<AssistantPage />} />
                    <Route path="/my-schedule" element={<MySchedulePage />} />
                    <Route path="/my-program" element={<MyProgramPage />} />
                    <Route path="/workout/:scheduledWorkoutId" element={<WorkoutPage />} />
                    <Route
                      path="/workout/:scheduledWorkoutId/finish"
                      element={<FinishSessionPage />}
                    />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/settings/profile" element={<ProfilePage />} />
                    <Route path="/settings/progress" element={<ProgressPage />} />
                    <Route path="/settings/weight" element={<WeightHistoryPage />} />
                    <Route path="/settings/privacy" element={<PrivacyPage />} />
                    <Route path="/settings/about" element={<AboutPage />} />
                    <Route path="/settings/password" element={<ChangePasswordPage />} />
                    <Route path="*" element={<HomeRedirect />} />
                  </Routes>
                </AppShell>
              </RequireOnboarding>
            </RequireAuth>
          }
        />
      </Routes>
    </LazyBoundary>
  )
}
