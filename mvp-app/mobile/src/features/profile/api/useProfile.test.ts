import { MutationObserver, QueryClient } from "@tanstack/react-query"
import { api } from "~/api/client"
import { saveBodyMetricOptions } from "./useProfile"

jest.mock("~/api/client", () => ({ api: { get: jest.fn(), post: jest.fn() } }))

afterEach(() => jest.useRealTimers())

it("lưu cân nặng: hồ sơ và lịch sử có số mới ngay, giữ chiều cao cũ, đo lại trong ngày là ghi đè", async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 24, 9), doNotFake: ["setTimeout", "queueMicrotask", "nextTick"] })
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
  const before = { heightCm: 170, weightKg: 70, measuredOn: "2026-12-20" }
  client.setQueryData(["profile"], { fullName: "Lâm", latestBodyMetric: before })
  client.setQueryData(["body-metrics"], [before])
  jest.mocked(api.post).mockResolvedValue(undefined)
  const save = new MutationObserver(client, saveBodyMetricOptions(client))

  await save.mutate({ weightKg: 71 })
  await save.mutate({ weightKg: 71.5 })

  expect(client.getQueryData(["profile"])).toMatchObject({
    latestBodyMetric: { heightCm: 170, weightKg: 71.5, measuredOn: "2026-12-24" },
  })
  expect(client.getQueryData(["body-metrics"])).toEqual([
    { heightCm: null, weightKg: 71.5, waistCm: null, neckCm: null, hipCm: null, measuredOn: "2026-12-24" },
    before,
  ])
})
