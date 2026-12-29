import { queryOptions, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "expo-router"
import { api, ApiError } from "~/api/client"
import type { SessionResponse } from "@/features/workout/types"
import type { ScheduleResponse } from "@/features/schedule/types"

export const scheduleQuery = queryOptions({
  queryKey: ["schedule"],
  queryFn: () => api.get<ScheduleResponse>("/schedule"),
  retry: false, // 404 = chưa có chương trình, không phải lỗi tạm thời — không cần thử lại
})

export function useSchedule() {
  return useQuery(scheduleQuery)
}

/**
 * Buổi đã log của một ngày: xem lại buổi đã tập, hoặc biết buổi hôm nay đang dở
 * để đổi nút thành "Tiếp tục". 404 nghĩa là ngày đó chưa tập — không phải lỗi.
 */
export function useSessionOfDay(scheduledWorkoutId: string | null) {
  return useQuery(sessionOfDayQuery(scheduledWorkoutId))
}

/** Nhiều ngày một lúc, chung bộ nhớ đệm với useSessionOfDay: khối ngày nghỉ đếm set 7 ngày qua. */
export function useSessionsOfDays(scheduledWorkoutIds: string[]) {
  return useQueries({ queries: scheduledWorkoutIds.map((id) => sessionOfDayQuery(id)) })
}

function sessionOfDayQuery(scheduledWorkoutId: string | null) {
  return queryOptions({
    queryKey: ["session-of-day", scheduledWorkoutId],
    queryFn: async () => {
      try {
        return await api.get<SessionResponse>(`/sessions?scheduledWorkoutId=${scheduledWorkoutId}`)
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null
        throw e
      }
    },
    enabled: scheduledWorkoutId !== null,
    retry: false,
  })
}

/**
 * Tạo chương trình xong thì vào thẳng Lịch, chọn sẵn buổi đầu tiên — thay cho màn
 * "Xong" chỉ có một câu và một nút. Lấy lịch mới từ server vì lịch vừa sinh lại.
 */
export function useOpenFirstWorkout() {
  const queryClient = useQueryClient()
  const router = useRouter()
  // Bỏ hết màn chồng trên đáy stack rồi mới thay: replace trần chồng thêm một bộ tab mới, còn
  // dismissTo sót ca onboarding → Chọn chương trình → Tự thiết kế (không có bộ tab nào bên dưới, vuốt
  // lùi về lại màn chọn chương trình) — code-reviewer 10-02 #2 vòng 1, vòng 2.
  const go = (href: string) => {
    if (router.canDismiss()) router.dismissAll()
    router.replace(href)
  }
  return async () => {
    try {
      const schedule = await queryClient.fetchQuery(scheduleQuery)
      const first = schedule.workouts.map((w) => w.scheduledOn).sort()[0]
      go(first ? `/schedule?ngay=${first}` : "/schedule")
    } catch {
      // Chương trình đã tạo xong; chỉ lấy lịch lỗi thì vẫn vào Lịch, màn đó tự báo lỗi và cho thử lại.
      go("/schedule")
    }
  }
}
