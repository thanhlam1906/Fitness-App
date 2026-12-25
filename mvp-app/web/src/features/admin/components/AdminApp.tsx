import { Navigate, Route, Routes } from "react-router"
import { AdminShell } from "@/features/admin/components/AdminShell"
import { AuditLogPage } from "@/features/admin/pages/AuditLogPage"
import { CorpusPage } from "@/features/admin/pages/CorpusPage"
import { DashboardPage } from "@/features/admin/pages/DashboardPage"
import { ExerciseFormPage } from "@/features/admin/pages/ExerciseFormPage"
import { ExerciseListPage } from "@/features/admin/pages/ExerciseListPage"
import { FoodListPage } from "@/features/admin/pages/FoodListPage"
import { TemplateFormPage } from "@/features/admin/pages/TemplateFormPage"
import { TemplateListPage } from "@/features/admin/pages/TemplateListPage"
import { UserDetailPage } from "@/features/admin/pages/UserDetailPage"
import { UserListPage } from "@/features/admin/pages/UserListPage"
import { WorkoutInsightsPage } from "@/features/admin/pages/WorkoutInsightsPage"
import { ChangePasswordPage } from "@/features/auth/pages/ChangePasswordPage"

/**
 * Khung và mọi màn quản trị, thành một gói mã riêng: AppShell chỉ tải khi quản trị viên vào /admin, sau khi đã kiểm vai
 * trò. Một gói chung chứ không tách từng màn: quản trị viên đi qua lại nhiều màn, tách nhỏ là mỗi màn chờ tải một lần.
 */
export function AdminApp() {
  return (
    <AdminShell>
      <Routes>
        <Route path="/admin" element={<DashboardPage />} />
        <Route path="/admin/password" element={<ChangePasswordPage inAdmin />} />
        <Route path="/admin/users" element={<UserListPage />} />
        <Route path="/admin/users/:userId" element={<UserDetailPage />} />
        <Route path="/admin/audit" element={<AuditLogPage />} />
        <Route path="/admin/sessions" element={<WorkoutInsightsPage />} />
        <Route path="/admin/exercises" element={<ExerciseListPage />} />
        <Route path="/admin/exercises/:id" element={<ExerciseFormPage />} />
        <Route path="/admin/foods" element={<FoodListPage />} />
        <Route path="/admin/templates" element={<TemplateListPage />} />
        <Route path="/admin/templates/:id" element={<TemplateFormPage />} />
        <Route path="/admin/corpus" element={<CorpusPage />} />
        <Route path="/admin/corpus/uploads/:uploadId" element={<CorpusPage />} />
        <Route path="/admin/corpus/documents/:documentId" element={<CorpusPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AdminShell>
  )
}
