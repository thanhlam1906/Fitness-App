import { MutationObserver, QueryClient, QueryObserver } from "@tanstack/react-query"
import type { ScheduleResponse } from "@/features/schedule/types"
import type { SessionResponse, SetLogInput } from "@/features/workout/types"
import { api } from "~/api/client"
import { finishSessionOptions, logSetOptions } from "./useWorkoutSession"

jest.mock("~/api/client", () => ({ api: { get: jest.fn(), post: jest.fn() } }))
const post = api.post as jest.Mock

const session = { id: "s1", scheduledWorkoutId: "w1", status: "IN_PROGRESS", sets: [] }
const logged = { id: "l1", exerciseId: "e1", setIndex: 1, reps: 8, loadKg: 60 }
const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })

it("ghi set khi buổi còn đang tải (màn vẽ tạm từ Lịch): set vừa ghi không bị bản tải trước đó xoá mất", async () => {
  const client = newClient()
  let firstReply!: (value: unknown) => void
  const replies = [new Promise((done) => (firstReply = done)), Promise.resolve({ ...session, sets: [logged] })]
  // Lời gọi mở buổi đi trước khi ghi set, về sau: trong đó chưa có set này.
  const closeScreen = new QueryObserver(client, { queryKey: ["session", "w1"], queryFn: () => replies.shift() }).subscribe(() => {})
  post.mockResolvedValue(logged)

  await new MutationObserver(client, logSetOptions(client, "w1", "s1")).mutate({ exerciseId: "e1", setIndex: 1 } as SetLogInput)
  firstReply(session)
  await new Promise((done) => setTimeout(done, 0))

  expect(client.getQueryData<SessionResponse>(["session", "w1"])?.sets).toEqual([logged])
  closeScreen()
})

it("kết buổi: Lịch, thẻ ngày và màn buổi tập đổi sang đã tập ngay từ phản hồi", async () => {
  const client = newClient()
  const done = { ...session, status: "DONE", sets: [logged] }
  post.mockResolvedValue(done)
  client.setQueryData(["session", "w1"], session)
  client.setQueryData(["schedule"], {
    workouts: [
      { id: "w1", status: "PLANNED", inProgress: true },
      { id: "w2", status: "PLANNED", inProgress: false },
    ],
  })

  await new MutationObserver(client, finishSessionOptions(client, "s1")).mutate({ painReports: [], sessionRpe: null })

  expect(client.getQueryData<ScheduleResponse>(["schedule"])?.workouts).toEqual([
    { id: "w1", status: "DONE", inProgress: false },
    { id: "w2", status: "PLANNED", inProgress: false },
  ])
  expect(client.getQueryData(["session-of-day", "w1"])).toEqual(done)
  expect(client.getQueryData(["session", "w1"])).toEqual(done)
})
