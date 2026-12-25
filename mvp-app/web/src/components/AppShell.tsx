import { lazy, type ReactNode } from "react"
import { Navigate, useLocation } from "react-router"
import { useAuth } from "@/features/auth/components/AuthContext"
import { RequireAdmin } from "@/features/auth/components/RequireAdmin"
import { isAdminPathBlocked } from "@/features/auth/utils/adminGate"
import { UserShell } from "./UserShell"

const AdminApp = lazy(() => import("@/features/admin/components/AdminApp").then((m) => ({ default: m.AdminApp })))

/**
 * Một app React, hai khung: bản user chạy một cột kiểu điện thoại, bản admin
 * chạy sidebar toàn màn hình (design "Fitness MVP", màn 01–10 vs 11–12).
 * Chặn vai trò TRƯỚC khi dựng AdminApp: sidebar admin tự gọi API quản trị khi mount, và người tập không việc gì
 * phải tải mã quản trị.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { role } = useAuth()
  if (isAdminPathBlocked(pathname, role)) return <Navigate to="/schedule" replace />
  return pathname.startsWith("/admin") ? (
    <RequireAdmin>
      <AdminApp />
    </RequireAdmin>
  ) : (
    <UserShell>{children}</UserShell>
  )
}
