import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import type { ScheduleResponse } from "@/features/schedule/types"
import type { SessionResponse, SetLogInput } from "@/features/workout/types"
import { useFinishSession, useLogSet, useWorkoutSession } from "./useWorkoutSession"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

const session = { id: "s1", scheduledWorkoutId: "w1", status: "IN_PROGRESS", sets: [] }
const logged = { id: "l1", exerciseId: "e1", setIndex: 1, reps: 8, loadKg: 60 }

let client: QueryClient
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
)

beforeEach(() => {
  vi.resetAllMocks()
  client = new QueryClient()
})

it("ghi set khi buổi còn đang tải (màn vẽ tạm từ Lịch): set vừa ghi không bị bản tải trước đó xoá mất", async () => {
  client.setQueryData(["session-of-day", "w1"], session)
  let firstReply!: (value: unknown) => void
  const replies = [new Promise((done) => (firstReply = done)), Promise.resolve({ ...session, sets: [logged] })]
  api.post.mockImplementation((path: string) => (path === "/sessions" ? replies.shift() : Promise.resolve(logged)))
  const { result } = renderHook(() => ({ session: useWorkoutSession("w1"), log: useLogSet("w1", "s1") }), { wrapper })
  expect(result.current.session.data?.id).toBe("s1")

  await act(async () => {
    await result.current.log.mutateAsync({ exerciseId: "e1", setIndex: 1 } as SetLogInput)
    // Lời gọi mở buổi đi trước khi ghi set, về sau: trong đó chưa có set này.
    firstReply(session)
  })

  expect(client.getQueryData<SessionResponse>(["session", "w1"])?.sets).toEqual([logged])
})

it("kết buổi: Lịch và thẻ ngày đổi sang đã tập ngay từ phản hồi, mở lại buổi thì hỏi lại máy chủ", async () => {
  const done = { ...session, status: "DONE", sets: [logged] }
  api.post.mockResolvedValue(done)
  client.setQueryData(["session", "w1"], session)
  client.setQueryData(["schedule"], {
    workouts: [
      { id: "w1", status: "PLANNED", inProgress: true },
      { id: "w2", status: "PLANNED", inProgress: false },
    ],
  })
  const { result } = renderHook(() => useFinishSession("s1"), { wrapper })

  await act(async () => {
    await result.current.mutateAsync({ painReports: [], sessionRpe: null })
  })

  expect(client.getQueryData<ScheduleResponse>(["schedule"])?.workouts).toEqual([
    { id: "w1", status: "DONE", inProgress: false },
    { id: "w2", status: "PLANNED", inProgress: false },
  ])
  expect(client.getQueryData(["session-of-day", "w1"])).toEqual(done)
  expect(client.getQueryState(["session", "w1"])?.isInvalidated).toBe(true)
})
