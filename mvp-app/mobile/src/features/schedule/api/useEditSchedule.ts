import { mutationOptions, type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "~/api/client"
import type { ScheduledExerciseView, ScheduledWorkoutView } from "@/features/schedule/types"
import { scheduleQuery } from "~/features/schedule/api/useSchedule"

type Targets = {
  targetSets: number
  targetReps: number
  targetRepsMax: number
  targetLoadKg: number | null
  restSeconds: number | null
}

/**
 * Sửa một bài trong lịch: server nhận xong thì ghép ngay vào lịch đang giữ để khung đóng là thấy số mới. Lịch của server
 * tải ở nền, và chỉ sau lượt cuối: lưu một lúc ba bài mà tải lại cả lịch ba lần thì người tập chờ gấp mấy lần.
 */
export function scheduleEditOptions<V, R>(
  client: QueryClient,
  send: (v: V) => Promise<R>,
  edit: (exercises: ScheduledExerciseView[], workout: ScheduledWorkoutView, v: V, result: R) => ScheduledExerciseView[],
) {
  return mutationOptions({
    mutationKey: ["schedule"],
    mutationFn: send,
    onSuccess: (result, v) => {
      client.setQueryData(
        scheduleQuery.queryKey,
        (s) => s && { ...s, workouts: s.workouts.map((w) => ({ ...w, exercises: edit(w.exercises, w, v, result) })) },
      )
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: ["schedule"] }) === 1) void client.invalidateQueries({ queryKey: ["schedule"] })
    },
  })
}

export const updateExerciseOptions = (client: QueryClient) =>
  scheduleEditOptions(
    client,
    ({ id, ...targets }: Targets & { id: string }) => api.put<ScheduledExerciseView>(`/schedule/exercises/${id}`, targets),
    // Chỉ lấy set, rep, tạ, nghỉ vừa gửi: bản server trả ở đây không kèm lý do tăng tạ.
    (exercises, _workout, { id, ...targets }) => exercises.map((e) => (e.id === id ? { ...e, ...targets } : e)),
  )

export function useUpdateScheduledExercise() {
  return useMutation(updateExerciseOptions(useQueryClient()))
}

export function useAddScheduledExercise() {
  return useMutation(
    scheduleEditOptions(
      useQueryClient(),
      ({ workoutId, ...body }: Targets & { workoutId: string; exerciseId: string }) =>
        api.post<ScheduledExerciseView>(`/schedule/workouts/${workoutId}/exercises`, body),
      (exercises, workout, { workoutId }, added) => (workout.id === workoutId ? [...exercises, added] : exercises),
    ),
  )
}

export const removeExerciseOptions = (client: QueryClient) =>
  scheduleEditOptions(
    client,
    (id: string) => api.del<void>(`/schedule/exercises/${id}`),
    (exercises, _workout, id) => exercises.filter((e) => e.id !== id),
  )

export function useRemoveScheduledExercise() {
  return useMutation(removeExerciseOptions(useQueryClient()))
}

export type ExerciseTarget = {
  exerciseId: string
  targetSets: number
  targetReps: number
  targetRepsMax: number
  targetLoadKg: number | null
}

/**
 * Sửa một loại buổi cho mọi buổi còn lại — một lời gọi, một transaction ở backend. Buổi nào được áp do backend chọn, nên
 * chờ lịch mới về rồi mới xong.
 */
export function useEditProgramDay() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { label: string; remove: string[]; update: ExerciseTarget[]; add: ExerciseTarget[] }) =>
      api.put<{ updatedWorkouts: number }>("/schedule/days", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["schedule"] }),
  })
}

/** Đổi ngày tập: ngày các buổi và ngày nghỉ của chương trình cùng đổi. */
export function useChangeTrainingDays() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (days: number[]) => api.put<{ movedWorkouts: number }>("/programs/current/training-days", { days }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["schedule"] })
      queryClient.invalidateQueries({ queryKey: ["program-current"] })
    },
  })
}

/** Lịch đã hết: tập tiếp 4 tuần. Chờ lịch mới về rồi mới xong, vì thẻ "đã kết thúc" ẩn theo lịch. */
export function useContinueProgram() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<void>("/schedule/continue", {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["schedule"] }),
  })
}
