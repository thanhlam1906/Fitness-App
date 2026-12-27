import type { QueryClient } from "@tanstack/react-query"
import { toIso } from "@/features/schedule/utils/weeks"
import { threadQuery } from "~/features/assistant/api/useThreads"
import { getCurrentThread } from "~/features/assistant/utils/currentThread"
import { foodsQuery, mealDayQuery } from "~/features/nutrition/api/useMeals"
import { bodyMetricsQuery, profileQuery, progressQuery } from "~/features/profile/api/useProfile"
import { currentProgramQuery } from "~/features/program/api/useCurrentProgram"
import { scheduleQuery } from "~/features/schedule/api/useSchedule"

// Bản mobile của web/src/components/tabData.ts.

/**
 * Hồ sơ và lịch, gọi cùng lúc ngay khi mở app. Để tự chạy thì lớp chặn đọc xong hồ sơ mới dựng màn Lịch, màn Lịch mới
 * gọi lịch: hai lượt mạng nối đuôi nhau. Xong khi cả hai đã về hoặc đã lỗi (prefetchQuery không ném lỗi), để màn chờ
 * lúc mở app biết lúc nào tắt.
 */
export function prefetchFirstScreen(client: QueryClient) {
  return Promise.all([client.prefetchQuery(profileQuery), client.prefetchQuery(scheduleQuery)])
}

/** Dữ liệu mở đầu của ba tab còn lại, để mở tab là có nội dung ngay thay vì khung chờ. */
export function prefetchOtherTabs(client: QueryClient) {
  const threadId = getCurrentThread()
  // Có sẵn trong máy và chưa mutation nào đánh dấu cũ thì không gọi lại; màn tab tự làm mới khi quay về.
  const once = { staleTime: Infinity }
  void client.prefetchQuery({ ...mealDayQuery(toIso(new Date())), ...once })
  void client.prefetchQuery({ ...foodsQuery, ...once })
  if (threadId) void client.prefetchQuery({ ...threadQuery(threadId), ...once })
  void client.prefetchQuery({ ...currentProgramQuery, ...once })
  void client.prefetchQuery({ ...progressQuery(4), ...once })
  void client.prefetchQuery({ ...bodyMetricsQuery, ...once })
}
