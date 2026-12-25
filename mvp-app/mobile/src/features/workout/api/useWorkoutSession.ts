import { mutationOptions, type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api, ApiError } from "~/api/client"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import type { FinishSessionInput, SessionResponse, SetLogInput, SetLogResponse } from "@/features/workout/types"
import { scheduleEditOptions } from "~/features/schedule/api/useEditSchedule"
import { scheduleQuery } from "~/features/schedule/api/useSchedule"

const sessionKey = (scheduledWorkoutId: string) => ["session", scheduledWorkoutId] as const

/**
 * §5.1 concept-frontend-v1.md: "buổi tập đang dở là dữ liệu server".
 *
 * POST /sessions là idempotent theo scheduledWorkoutId — buổi đang dở thì
 * backend trả lại chính nó kèm các set đã log, chưa có thì tạo mới. Nên KHÔNG
 * cần nhớ sessionId trên máy nữa: tắt app, đổi máy, khoá màn hình giữa
 * buổi — mở lại vẫn đúng chỗ đang dở.
 *
 * Dùng useQuery với một POST là cố ý: về mặt ngữ nghĩa đây là "lấy buổi tập
 * đang mở", chỉ là backend cần tạo nếu chưa có. Gọi lại không sinh thêm gì.
 */
export function useWorkoutSession(scheduledWorkoutId: string) {
  const queryClient = useQueryClient()
  return useQuery({
    queryKey: sessionKey(scheduledWorkoutId),
    queryFn: async () => {
      const session = await api.post<SessionResponse>("/sessions", { scheduledWorkoutId })
      // Tab Lịch vẫn dựng sẵn bên dưới và không tự tải lại (khác web): báo ngay buổi đang dở để thẻ
      // hôm nay đổi thành "Tiếp tục" và ẩn "Sửa buổi này" (code-reviewer 10-02 #1).
      queryClient.setQueryData(["session-of-day", scheduledWorkoutId], session)
      void queryClient.invalidateQueries({ queryKey: ["schedule"] })
      return session
    },
    staleTime: Infinity, // cache đã được ghi lại sau mỗi log set, không cần refetch nền
    // 409 = ngày đã tập xong: thử lại vẫn 409, chỉ làm người dùng chờ thêm.
    retry: (count, error) => !(error instanceof ApiError && error.status === 409) && count < 3,
    // Bấm "Tiếp tục": màn Lịch đã đọc buổi đang dở này, vẽ luôn từ đó trong lúc chờ POST.
    placeholderData: () => {
      const seen = queryClient.getQueryData<SessionResponse | null>(["session-of-day", scheduledWorkoutId])
      return seen?.status === "IN_PROGRESS" ? seen : undefined
    },
  })
}

export function logSetOptions(client: QueryClient, scheduledWorkoutId: string, sessionId: string | undefined) {
  return mutationOptions({
    mutationFn: (input: SetLogInput) => api.post<SetLogResponse>(`/sessions/${sessionId}/sets`, input),
    onSuccess: async (saved) => {
      const queryKey = sessionKey(scheduledWorkoutId)
      // Màn đang vẽ tạm từ Lịch, buổi thật chưa về: bản đang trên đường có thể chưa có set này. Bỏ nó, lấy lại.
      // Phải huỷ trước: chưa có dữ liệu thì refetch chỉ bám vào lời gọi cũ.
      if (!client.getQueryData(queryKey)) {
        await client.cancelQueries({ queryKey })
        return client.refetchQueries({ queryKey })
      }
      // Ghi thẳng vào cache thay vì invalidate: log set là thao tác liên tục
      // giữa buổi, refetch cả session mỗi lần là thừa.
      client.setQueryData<SessionResponse>(queryKey, (prev) =>
        prev == null
          ? prev
          : {
              ...prev,
              sets: [
                ...prev.sets.filter(
                  (s) => !(s.exerciseId === saved.exerciseId && s.setIndex === saved.setIndex),
                ),
                saved,
              ],
            },
      )
    },
  })
}

export function useLogSet(scheduledWorkoutId: string, sessionId: string | undefined) {
  return useMutation(logSetOptions(useQueryClient(), scheduledWorkoutId, sessionId))
}

export function finishSessionOptions(client: QueryClient, sessionId: string | undefined) {
  return mutationOptions({
    mutationFn: (input: FinishSessionInput) =>
      api.post<SessionResponse>(`/sessions/${sessionId}/finish`, input),
    onSuccess: (finished) => {
      const id = finished.scheduledWorkoutId
      if (id) {
        // Màn buổi tập đọc trạng thái từ cache này (staleTime Infinity): ghi DONE để không ghi set
        // hay kết buổi lần nữa từ màn cũ (code-reviewer 10-02 #2).
        client.setQueryData(sessionKey(id), finished)
        client.setQueryData(["session-of-day", id], finished)
      }
      // Về Lịch là thấy "đã tập" ngay từ phản hồi này. Vẫn tải lại lịch ở nền: các buổi sau có thể vừa đổi tạ.
      client.setQueryData(
        scheduleQuery.queryKey,
        (s) =>
          s && {
            ...s,
            workouts: s.workouts.map((w) => (w.id === id ? { ...w, status: "DONE" as const, inProgress: false } : w)),
          },
      )
      void client.invalidateQueries({ queryKey: ["schedule"] })
      void client.invalidateQueries({ queryKey: ["session-of-day"] })
      // Tiến bộ ở màn Cài đặt tính từ các buổi đã xong.
      void client.invalidateQueries({ queryKey: ["progress"] })
    },
  })
}

export function useFinishSession(sessionId: string | undefined) {
  return useMutation(finishSessionOptions(useQueryClient(), sessionId))
}

export function useSubstitutes(exerciseId: string | null) {
  return useQuery({
    queryKey: ["substitutes", exerciseId],
    queryFn: () =>
      api.get<{ id: string; nameVi: string | null; nameEn: string; equipment: string[] }[]>(
        `/exercises/${exerciseId}/substitutes`,
      ),
    enabled: exerciseId != null,
  })
}

/** Bài đau hai buổi liền thì server đổi cả các buổi sau; các buổi đó theo lịch tải lại ở nền. */
export function useSubstitute() {
  return useMutation(
    scheduleEditOptions(
      useQueryClient(),
      ({ scheduledExerciseId, exerciseId }: { scheduledExerciseId: string; exerciseId: string }) =>
        api.post<ScheduledExerciseView>(`/schedule/exercises/${scheduledExerciseId}/substitute`, { exerciseId }),
      (exercises, _workout, _v, swapped) => exercises.map((e) => (e.id === swapped.id ? swapped : e)),
    ),
  )
}
