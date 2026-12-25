import type { QueryClient } from "@tanstack/react-query"
import { threadQuery } from "@/features/assistant/api/useThreads"
import { getCurrentThread } from "@/features/assistant/utils/currentThread"
import { foodsQuery, mealDayQuery } from "@/features/nutrition/api/useMeals"
import { bodyMetricsQuery, progressQuery } from "@/features/profile/api/useProfile"
import { currentProgramQuery } from "@/features/program/api/useCurrentProgram"
import { scheduleQuery } from "@/features/schedule/api/useSchedule"
import { toIso } from "@/features/schedule/utils/weeks"

// Có sẵn trong máy và chưa mutation nào đánh dấu cũ thì không gọi lại; màn tab tự làm mới theo staleTime của nó.
const ONCE = { staleTime: Infinity }

/** Dữ liệu mở đầu của từng tab, gọi trước để mở tab là có nội dung ngay thay vì khung chờ. */
const LOAD: Record<string, (client: QueryClient) => unknown> = {
  "/schedule": (client) => client.prefetchQuery({ ...scheduleQuery, ...ONCE }),
  "/meals": (client) =>
    Promise.all([
      client.prefetchQuery({ ...mealDayQuery(toIso(new Date())), ...ONCE }),
      client.prefetchQuery({ ...foodsQuery, ...ONCE }),
    ]),
  "/assistant": (client) => {
    const id = getCurrentThread()
    return id && client.prefetchQuery({ ...threadQuery(id), ...ONCE })
  },
  "/settings": (client) =>
    Promise.all([
      client.prefetchQuery({ ...currentProgramQuery, ...ONCE }),
      client.prefetchQuery({ ...progressQuery(4), ...ONCE }),
      client.prefetchQuery({ ...bodyMetricsQuery, ...ONCE }),
    ]),
}

/** Tab đang mở, gọi ngay lúc nạp mã (main.tsx): không đợi React vẽ xong khung chờ mới gọi. "/" chuyển về Lịch. */
export function prefetchTab(client: QueryClient, path: string) {
  void LOAD[path === "/" ? "/schedule" : path]?.(client)
}

export function prefetchAllTabs(client: QueryClient) {
  for (const load of Object.values(LOAD)) void load(client)
}
