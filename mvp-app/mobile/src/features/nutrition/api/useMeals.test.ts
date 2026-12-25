import { MutationObserver, QueryClient } from "@tanstack/react-query"
import type { MealDay, MealEntry } from "@/features/nutrition/types"
import { api } from "~/api/client"
import { addMealsOptions, patchMealOptions } from "./useMeals"

jest.mock("~/api/client", () => ({ api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), del: jest.fn() } }))
const patch = api.patch as jest.Mock
const post = api.post as jest.Mock

const DATE = "2026-12-24"
const KEY = ["meals", DATE]
const entry = (id: string, kcal: number, eaten = false) =>
  ({ id, eaten, kcal, proteinG: 1, carbG: 1, fatG: 1, servings: 1, meal: "LUNCH" }) as unknown as MealEntry

/** gcTime vô hạn: không để lại bộ hẹn giờ dọn dữ liệu giữ jest chạy thêm 5 phút. */
const newClient = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })

function clientWith(...entries: MealEntry[]) {
  const client = newClient()
  client.setQueryData(KEY, { entries, planned: null, eaten: null } as unknown as MealDay)
  return client
}
const dayOf = (client: QueryClient) => client.getQueryData<MealDay>(KEY)!
const eatenOf = (client: QueryClient) => dayOf(client).entries.map((e) => e.eaten)
/** Đợi phần làm ngay khi bấm chạy xong; máy chủ vẫn chưa trả lời. */
const tick = () => new Promise((done) => setTimeout(done, 0))

beforeEach(() => {
  patch.mockReset()
  post.mockReset()
})

it("tích đã ăn: dấu tích và tổng đổi ngay, không đợi máy chủ", async () => {
  patch.mockReturnValue(new Promise(() => {}))
  const client = clientWith(entry("a", 300), entry("b", 500))

  void new MutationObserver(client, patchMealOptions(client, DATE)).mutate({ id: "b", eaten: true })
  await tick()

  expect(eatenOf(client)).toEqual([false, true])
  expect(dayOf(client).eaten.kcal).toBe(500)
})

it("máy chủ từ chối một món: chỉ món đó trở lại như cũ, món bấm sau vẫn giữ", async () => {
  let fail!: (e: Error) => void
  patch.mockReturnValueOnce(new Promise((_, no) => (fail = no))).mockResolvedValue({})
  const client = clientWith(entry("a", 300), entry("b", 500))
  const options = patchMealOptions(client, DATE)

  const first = new MutationObserver(client, options).mutate({ id: "a", eaten: true }).catch(() => {})
  const second = new MutationObserver(client, options).mutate({ id: "b", eaten: true })
  await tick()
  fail(new Error("mất mạng"))
  await Promise.all([first, second])

  expect(eatenOf(client)).toEqual([false, true])
})

it("thêm món: dòng máy chủ trả về hiện ngay, không chờ tải lại cả ngày", async () => {
  post.mockResolvedValue([entry("moi", 200)])
  const client = clientWith(entry("a", 300))

  await new MutationObserver(client, addMealsOptions(client, DATE)).mutate([])

  expect(dayOf(client).entries.map((e) => e.id)).toEqual(["a", "moi"])
  expect(dayOf(client).planned.kcal).toBe(500)
})
