import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import type { ScheduleResponse } from "@/features/schedule/types"
import { useAddScheduledExercise, useRemoveScheduledExercise, useUpdateScheduledExercise } from "./useEditSchedule"

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), del: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

/** Mỗi phản hồi về một nhịp riêng như mạng thật: ba lời gọi giả xong cùng một nhịp thì không có "lượt cuối". */
const after = <T,>(ms: number, value: T) => () => new Promise<T>((done) => setTimeout(() => done(value), ms))

const targets = { targetSets: 4, targetReps: 6, targetRepsMax: 8, targetLoadKg: 60, restSeconds: 90 }

it("lưu nhiều thay đổi của một buổi: lịch đang giữ đổi theo từng lượt, chỉ tải lại lịch một lần", async () => {
  const reason = { messageVi: "Tăng 2,5 kg" }
  const client = new QueryClient()
  client.setQueryData(["schedule"], {
    workouts: [
      { id: "w1", exercises: [{ id: "a", targetSets: 3, loadDecision: reason }, { id: "b", targetSets: 3 }] },
      { id: "w2", exercises: [{ id: "c", targetSets: 3 }] },
    ],
  })
  const invalidate = vi.spyOn(client, "invalidateQueries")
  api.put.mockImplementation(after(1, { id: "a", ...targets, loadDecision: null }))
  api.del.mockImplementation(after(10, undefined))
  api.post.mockImplementation(after(20, { id: "d", ...targets }))
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(
    () => ({ update: useUpdateScheduledExercise(), remove: useRemoveScheduledExercise(), add: useAddScheduledExercise() }),
    { wrapper },
  )

  await Promise.all([
    result.current.update.mutateAsync({ id: "a", ...targets }),
    result.current.remove.mutateAsync("b"),
    result.current.add.mutateAsync({ workoutId: "w1", exerciseId: "x", ...targets }),
  ])

  const [w1, w2] = client.getQueryData<ScheduleResponse>(["schedule"])!.workouts
  // Bản server trả khi sửa không kèm lý do tăng tạ: lý do đang hiện phải còn.
  expect(w1.exercises).toEqual([{ id: "a", ...targets, loadDecision: reason }, { id: "d", ...targets }])
  expect(w2.exercises).toEqual([{ id: "c", targetSets: 3 }])
  expect(invalidate).toHaveBeenCalledTimes(1)
})
