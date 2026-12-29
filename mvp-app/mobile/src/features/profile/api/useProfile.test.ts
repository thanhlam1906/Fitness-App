import { MutationObserver, QueryClient } from "@tanstack/react-query"
import { api } from "~/api/client"
import { patchProfileOptions, saveBodyMetricOptions } from "./useProfile"

jest.mock("~/api/client", () => ({ api: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }))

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

it("lưu vòng eo ở Hồ sơ: gửi đúng trường, hồ sơ và mức ăn gợi ý tải lại", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
  client.setQueryData(["profile"], { latestBodyMetric: { heightCm: 172, weightKg: 68, measuredOn: "2026-12-20" } })
  client.setQueryData(["nutrition-settings"], { target: { kcal: 2400 } })
  jest.mocked(api.post).mockResolvedValue(undefined)

  await new MutationObserver(client, saveBodyMetricOptions(client, true)).mutate({ waistCm: 82.5 })

  expect(api.post).toHaveBeenCalledWith("/me/body-metrics", { waistCm: 82.5 })
  expect(client.getQueryData(["profile"])).toMatchObject({ latestBodyMetric: { heightCm: 172, waistCm: 82.5 } })
  expect(client.getQueryState(["profile"])?.isInvalidated).toBe(true)
  expect(client.getQueryState(["nutrition-settings"])?.isInvalidated).toBe(true)
})

it("đổi hồ sơ thì mức ăn gợi ý tải lại", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
  client.setQueryData(["nutrition-settings"], { target: { kcal: 2400 } })
  jest.mocked(api.patch).mockResolvedValue({ gender: "F" })

  await new MutationObserver(client, patchProfileOptions(client)).mutate({ gender: "F" })

  expect(client.getQueryData(["profile"])).toEqual({ gender: "F" })
  expect(client.getQueryState(["nutrition-settings"])?.isInvalidated).toBe(true)
})
