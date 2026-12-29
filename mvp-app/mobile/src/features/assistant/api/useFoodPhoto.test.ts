import { MutationObserver, QueryClient } from "@tanstack/react-query"
import type { Card } from "@/features/assistant/types"
import { api } from "~/api/client"
import { applyMealPlanOptions } from "./useFoodPhoto"
import { threadKey } from "./useThreads"

jest.mock("~/api/client", () => ({ api: { post: jest.fn(), get: jest.fn() } }))
const post = api.post as jest.Mock
/** gcTime vô hạn: không để lại bộ hẹn giờ dọn dữ liệu giữ jest chạy thêm 5 phút. */
const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })

const card = (status: "PROPOSED" | "APPLIED") =>
  ({
    kind: "MEAL_PLAN",
    mealPlan: { status, from: "2026-12-29", to: "2026-12-29", allergyNote: false, days: [] },
  }) as unknown as Card

it("đồng ý thực đơn: thẻ đã thêm thay ngay trong cuộc trò chuyện, thực đơn mọi ngày tải lại", async () => {
  post.mockResolvedValue(card("APPLIED"))
  const client = newClient()
  client.setQueryData(threadKey("t1"), {
    id: "t1",
    title: "",
    messages: [{ id: "m1", card: card("PROPOSED") }],
    pendingReviews: [],
  })
  client.setQueryData(["meals", "2026-12-31"], { entries: [] })

  await new MutationObserver(client, applyMealPlanOptions(client, "t1")).mutate("m1")

  expect(post).toHaveBeenCalledWith("/assistant/messages/m1/meal-plan", undefined)
  expect(client.getQueryData(threadKey("t1"))).toMatchObject({
    messages: [{ id: "m1", card: { mealPlan: { status: "APPLIED" } } }],
  })
  expect(client.getQueryState(["meals", "2026-12-31"])?.isInvalidated).toBe(true)
})
