import type { ExerciseInput } from "@/features/exercise/types"
import { parseFilmingGuide, type FilmingGuide } from "@/features/review/types"
import { VIEW_NAME, VIEW_ORDER, type ViewCode } from "@/lib/formMeasures"

/** Ô "Hướng dẫn quay" của form admin (doc/design-anh-bai-tap-v1.md §2). */
export type GuideForm = {
  distance: string
  lighting: string
  duration: string
  notes: Record<ViewCode, string>
}

/**
 * Giá trị của form "Thông tin bài": ô hướng dẫn quay được ghép lại thành filmingGuide lúc lưu; cách tập,
 * lỗi hay gặp là ô nhiều dòng (mỗi dòng một mục), tách lại thành danh sách lúc lưu.
 * Không giữ filmingGuide thô: máy chủ trả chuỗi JSON khác nhau giữa lúc lưu và lúc tải (Postgres viết lại), form thấy
 * giá trị đổi là tự đặt lại, mất chữ admin vừa gõ tiếp sau khi lưu.
 */
export type ExerciseFormValues = Omit<ExerciseInput, "filmingGuide" | "stepsVi" | "mistakesVi"> & {
  guide: GuideForm
  stepsText: string
  mistakesText: string
}

const TIPS = ["distance", "lighting", "duration"] as const

/** JSON đã lưu → ô form. JSON hỏng (admin nhập tay thời còn ô JSON) thì form trống thay vì vỡ màn. */
export function guideToForm(raw: string | null): GuideForm {
  const guide = parseFilmingGuide(raw)
  const noteOf = (view: ViewCode) => guide?.angles?.find((a) => a.code === view)?.why ?? ""
  return {
    distance: guide?.distance ?? "",
    lighting: guide?.lighting ?? "",
    duration: guide?.duration ?? "",
    notes: { SAGITTAL: noteOf("SAGITTAL"), FRONTAL: noteOf("FRONTAL"), DIAGONAL: noteOf("DIAGONAL") },
  }
}

/**
 * Ô form → JSON đúng dạng cũ mà màn gửi clip (web, mobile) đang đọc. Bỏ ô trống để người tập thấy câu
 * dặn mặc định; form trống hết thì "" (backend lưu NULL).
 */
export function formToGuide(form: GuideForm): string {
  const guide: FilmingGuide = {}
  const angles = VIEW_ORDER.filter((v) => form.notes[v].trim() !== "").map((v) => ({
    code: v,
    label: VIEW_NAME[v],
    why: form.notes[v].trim(),
  }))
  if (angles.length > 0) guide.angles = angles
  for (const key of TIPS) {
    const value = form[key].trim()
    if (value !== "") guide[key] = value
  }
  return Object.keys(guide).length > 0 ? JSON.stringify(guide) : ""
}
