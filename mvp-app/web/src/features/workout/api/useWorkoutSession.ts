import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { useScheduleEdit } from "@/features/schedule/api/useEditSchedule"
import { scheduleQuery } from "@/features/schedule/api/useSchedule"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import type { FinishSessionInput, SessionResponse, SetLogInput, SetLogResponse } from "@/features/workout/types"

const sessionKey = (scheduledWorkoutId: string) => ["session", scheduledWorkoutId] as const

/**
 * §5.1 concept-frontend-v1.md: "buổi tập đang dở là dữ liệu server".
 *
 * POST /sessions là idempotent theo scheduledWorkoutId — buổi đang dở thì
 * backend trả lại chính nó kèm các set đã log, chưa có thì tạo mới. Nên KHÔNG
 * cần nhớ sessionId ở localStorage nữa: đóng tab, đổi máy, khoá màn hình giữa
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
      // POST vừa tạo buổi đang dở. Màn Lịch đọc trạng thái này qua hai query dưới và giữ 30 s (staleTime ở
      // main.tsx): không báo thì quay về vẫn thấy nút "Bắt đầu". Lịch chỉ đánh dấu cũ, tải lại khi về màn Lịch.
      queryClient.setQueryData(["session-of-day", scheduledWorkoutId], session)
      queryClient.invalidateQueries({ queryKey: ["schedule"], refetchType: "none" })
      return session
    },
    staleTime: Infinity, // cache đã được ghi lại sau mỗi log set, không cần refetch nền
    // Bấm "Tiếp tục": màn Lịch đã đọc buổi đang dở này, vẽ luôn từ đó trong lúc chờ POST.
    placeholderData: () => {
      const seen = queryClient.getQueryData<SessionResponse | null>(["session-of-day", scheduledWorkoutId])
      return seen?.status === "IN_PROGRESS" ? seen : undefined
    },
  })
}

export function useLogSet(scheduledWorkoutId: string, sessionId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: SetLogInput) => api.post<SetLogResponse>(`/sessions/${sessionId}/sets`, input),
    onSuccess: async (saved) => {
      const queryKey = sessionKey(scheduledWorkoutId)
      // Màn đang vẽ tạm từ Lịch, buổi thật chưa về: bản đang trên đường có thể chưa có set này. Bỏ nó, lấy lại.
      // Phải huỷ trước: chưa có dữ liệu thì refetch chỉ bám vào lời gọi cũ.
      if (!queryClient.getQueryData(queryKey)) {
        await queryClient.cancelQueries({ queryKey })
        return queryClient.refetchQueries({ queryKey })
      }
      // Ghi thẳng vào cache thay vì invalidate: log set là thao tác liên tục
      // giữa buổi, refetch cả session mỗi lần là thừa.
      queryClient.setQueryData<SessionResponse>(queryKey, (prev) =>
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

export function useFinishSession(sessionId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: FinishSessionInput) =>
      api.post<SessionResponse>(`/sessions/${sessionId}/finish`, input),
    onSuccess: (saved) => {
      const id = saved.scheduledWorkoutId
      // Về Lịch là thấy "đã tập" ngay từ phản hồi này. Vẫn tải lại lịch ở nền: các buổi sau có thể vừa đổi tạ.
      queryClient.setQueryData(["session-of-day", id], saved)
      queryClient.setQueryData(
        scheduleQuery.queryKey,
        (s) =>
          s && {
            ...s,
            workouts: s.workouts.map((w) => (w.id === id ? { ...w, status: "DONE" as const, inProgress: false } : w)),
          },
      )
      queryClient.invalidateQueries({ queryKey: ["schedule"] })
      queryClient.invalidateQueries({ queryKey: ["session-of-day"] })
      // Tiến bộ ở màn Cài đặt tính từ các buổi đã xong.
      queryClient.invalidateQueries({ queryKey: ["progress"] })
      // Buổi đang giữ trong máy là bản lúc còn tập dở. Mở lại (nút Back) thì hỏi máy chủ để thấy "đã tập xong"; chưa
      // hỏi ngay vì màn kết buổi vẫn đang mở, gọi lúc này là tự nhận lỗi 409.
      queryClient.invalidateQueries({ queryKey: ["session"], refetchType: "none" })
    },
  })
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
  return useScheduleEdit(
    ({ scheduledExerciseId, exerciseId }: { scheduledExerciseId: string; exerciseId: string }) =>
      api.post<ScheduledExerciseView>(`/schedule/exercises/${scheduledExerciseId}/substitute`, { exerciseId }),
    (exercises, _workout, _v, swapped) => exercises.map((e) => (e.id === swapped.id ? swapped : e)),
  )
}
