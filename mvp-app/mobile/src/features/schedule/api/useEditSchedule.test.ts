import { MutationObserver, QueryClient } from "@tanstack/react-query"
import type { ScheduleResponse } from "@/features/schedule/types"
import { api } from "~/api/client"
import { removeExerciseOptions, updateExerciseOptions } from "./useEditSchedule"

jest.mock("~/api/client", () => ({ api: { get: jest.fn(), put: jest.fn(), post: jest.fn(), del: jest.fn() } }))

const targets = { targetSets: 4, targetReps: 6, targetRepsMax: 8, targetLoadKg: 60, restSeconds: 90 }

it("lưu nhiều thay đổi của một buổi: lịch đang giữ đổi theo từng lượt, chỉ tải lại lịch một lần", async () => {
  const reason = { messageVi: "Tăng 2,5 kg" }
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
  client.setQueryData(["schedule"], {
    workouts: [{ id: "w1", exercises: [{ id: "a", targetSets: 3, loadDecision: reason }, { id: "b", targetSets: 3 }] }],
  })
  const invalidate = jest.spyOn(client, "invalidateQueries")
  jest.mocked(api.put).mockResolvedValue({ id: "a", ...targets, loadDecision: null })
  // Về sau lượt sửa một nhịp như mạng thật: xong cùng lúc thì không có "lượt cuối".
  jest.mocked(api.del).mockImplementation(() => new Promise((done) => setTimeout(() => done(undefined), 10)))

  await Promise.all([
    new MutationObserver(client, updateExerciseOptions(client)).mutate({ id: "a", ...targets }),
    new MutationObserver(client, removeExerciseOptions(client)).mutate("b"),
  ])

  // Bản server trả khi sửa không kèm lý do tăng tạ: lý do đang hiện phải còn.
  expect(client.getQueryData<ScheduleResponse>(["schedule"])!.workouts[0].exercises).toEqual([
    { id: "a", ...targets, loadDecision: reason },
  ])
  expect(invalidate).toHaveBeenCalledTimes(1)
})
