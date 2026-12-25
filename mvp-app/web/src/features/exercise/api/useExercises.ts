import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import type {
  Exercise,
  ExerciseInput,
  ExerciseRow,
  FormCheck,
  FormCheckInput,
  ImageDrafts,
} from "@/features/exercise/types"

const exercisesKey = ["exercises"] as const
const allExercisesKey = [...exercisesKey, { all: true }] as const
const formChecksKey = (exerciseId: string) => ["exercises", exerciseId, "form-checks"] as const

/** Chỉ bài đang bật (ô chọn bài của người tập). guide=false: 1.328 bài kèm hướng dẫn là 1,1 MB, ô chọn không hiện chữ nào. */
export function useExercises() {
  return useQuery({ queryKey: exercisesKey, queryFn: () => api.get<ExerciseRow[]>("/exercises?guide=false") })
}

/**
 * Cả bài chưa duyệt và đã xoá, dành cho admin. Khoá riêng để hai danh sách không đè nhau trong cache, còn invalidate
 * theo ["exercises"] vẫn quét cả hai.
 */
export function useAllExercises() {
  return useQuery({ queryKey: allExercisesKey, queryFn: () => api.get<ExerciseRow[]>("/exercises?all=true&guide=false") })
}

export function useExercise(id: string) {
  return useQuery({
    queryKey: [...exercisesKey, id],
    queryFn: () => api.get<Exercise>(`/exercises/${id}`),
    enabled: !!id,
  })
}

/**
 * Sau khi lưu: chỉ chờ bài đang mở (và các khớp của nó). Hai danh sách tải ở nền, vì bản admin có 1.328 bài mà nút
 * "Đang lưu…" không việc gì phải đợi nó.
 */
function useRefreshExercise() {
  const queryClient = useQueryClient()
  return (id: string) => {
    void queryClient.invalidateQueries({ queryKey: exercisesKey, exact: true })
    void queryClient.invalidateQueries({ queryKey: allExercisesKey })
    // Số bài đang bật và số bài chấm form được ở thanh bên, Tổng quan.
    void queryClient.invalidateQueries({ queryKey: ["admin-overview"] })
    return queryClient.invalidateQueries({ queryKey: [...exercisesKey, id] })
  }
}

export function useSaveExercise(id?: string) {
  const queryClient = useQueryClient()
  const refresh = useRefreshExercise()
  return useMutation({
    mutationFn: (input: ExerciseInput) =>
      id ? api.put<Exercise>(`/exercises/${id}`, input) : api.post<Exercise>("/exercises", input),
    onSuccess: (saved) => {
      // PUT, POST trả về cả bài như GET (riêng filmingGuide khác cách viết JSON): ghi vào cache là trang bài thấy bản
      // mới, khỏi chờ gọi lại.
      queryClient.setQueryData([...exercisesKey, saved.id], saved)
      void refresh(saved.id)
    },
  })
}

/** Gửi các ô ảnh có bản nháp sau khi lưu bài (doc/design-anh-bai-tap-v1.md §2): file mới thì đặt, "remove" thì xoá. */
export function useSaveExerciseImages() {
  const refresh = useRefreshExercise()
  return useMutation({
    mutationFn: async ({ id, drafts }: { id: string; drafts: ImageDrafts }) => {
      for (const kind of ["still", "animated"] as const) {
        const draft = drafts[kind]
        if (draft === "remove") {
          await api.del<void>(`/exercises/${id}/images/${kind}`)
        } else if (draft) {
          const form = new FormData()
          form.append("file", draft)
          await api.postForm<void>(`/exercises/${id}/images/${kind}`, form)
        }
      }
    },
    // onSettled, không onSuccess: ảnh tĩnh lên rồi mà ảnh động lỗi thì danh sách vẫn phải thấy ảnh tĩnh mới.
    onSettled: (_data, _error, { id }) => refresh(id),
  })
}

export function useDeactivateExercise() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.del<Exercise>(`/exercises/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: exercisesKey }),
  })
}

export function useFormChecks(exerciseId: string) {
  return useQuery({
    queryKey: formChecksKey(exerciseId),
    queryFn: () => api.get<FormCheck[]>(`/exercises/${exerciseId}/form-checks`),
    enabled: !!exerciseId,
  })
}

export function useSaveFormCheck(exerciseId: string, id?: string) {
  const refresh = useRefreshExercise()
  return useMutation({
    mutationFn: (input: FormCheckInput) =>
      id
        ? api.put<FormCheck>(`/exercises/${exerciseId}/form-checks/${id}`, input)
        : api.post<FormCheck>(`/exercises/${exerciseId}/form-checks`, input),
    // Cả danh sách bài: analyzable, số khớp, checkViews đổi theo.
    onSuccess: () => refresh(exerciseId),
  })
}

export function useDeactivateFormCheck(exerciseId: string) {
  const refresh = useRefreshExercise()
  return useMutation({
    mutationFn: (id: string) => api.del<FormCheck>(`/exercises/${exerciseId}/form-checks/${id}`),
    // Cả danh sách bài: analyzable, số khớp, checkViews đổi theo.
    onSuccess: () => refresh(exerciseId),
  })
}

const familyKey = (exerciseId: string) => ["exercises", exerciseId, "movement-family"] as const

/** Nhóm động tác analyzer dùng để loại video quay nhầm bài (SQUAT, PUSHUP, LUNGE); null = không kiểm. */
export function useMovementFamily(exerciseId: string) {
  return useQuery({
    queryKey: familyKey(exerciseId),
    queryFn: () => api.get<{ movementFamily: string | null }>(`/exercises/${exerciseId}/form-checks/movement-family`),
    enabled: !!exerciseId,
  })
}

export function useSaveMovementFamily(exerciseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (movementFamily: string | null) =>
      api.put<{ movementFamily: string | null }>(`/exercises/${exerciseId}/form-checks/movement-family`, {
        movementFamily,
      }),
    onSuccess: (data) => queryClient.setQueryData(familyKey(exerciseId), data),
  })
}
