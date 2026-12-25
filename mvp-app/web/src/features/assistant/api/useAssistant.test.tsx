import type { ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { AskResponse, Card, ThreadDetail } from "@/features/assistant/types"
import { appendAnswer, threadKey } from "./useThreads"
import { useAssistant } from "./useAssistant"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

vi.mock("@/features/assistant/utils/currentThread", () => ({ getCurrentThread: () => "t1", setCurrentThread: vi.fn() }))

const old = { id: "m1", role: "USER", text: "cũ", sourceTitles: [], card: null, createdAt: "" }
const answer: AskResponse = {
  messageId: "m9",
  answer: "Chọn bài",
  threadId: "t1",
  sourceTitles: ["Sổ tay"],
  card: null,
  blocked: false,
  toolsCalled: [],
  guardResult: "OK",
}

let client: QueryClient
/** Hỏi một câu, trả về các tin đang có trong cuộc (chữ thôi) đúng lúc câu trả lời vừa về. */
async function ask(threadId: string | null) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useAssistant(), { wrapper })
  await result.current.mutateAsync({ question: "bài squat", threadId })
  return client.getQueryData<ThreadDetail>(threadKey("t1"))
}

beforeEach(() => {
  vi.resetAllMocks()
  // main.tsx giữ dữ liệu 30 s: câu thứ hai trong 30 s từng nhận bản cũ, tin mới không hiện (thử thật 11-30).
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } })
  api.post.mockResolvedValue(answer)
})

describe("useAssistant", () => {
  it("câu trả lời về là có ngay trong cuộc, sau các tin cũ, và cuộc được đánh dấu cần tải lại", async () => {
    client.setQueryData(threadKey("t1"), { id: "t1", title: "cũ", messages: [old], pendingReviews: [] })

    const thread = await ask("t1")

    expect(thread?.messages.map((m) => [m.role, m.text])).toEqual([
      ["USER", "cũ"],
      ["USER", "bài squat"],
      ["ASSISTANT", "Chọn bài"],
    ])
    expect(thread?.messages[2]).toMatchObject({ id: "m9", sourceTitles: ["Sổ tay"] })
    expect(client.getQueryState(threadKey("t1"))?.isInvalidated).toBe(true)
  })

  it("câu đầu của cuộc mới: mở cuộc ra là có sẵn câu hỏi và câu trả lời", async () => {
    const thread = await ask(null)

    expect(thread?.messages.map((m) => m.text)).toEqual(["bài squat", "Chọn bài"])
  })

  it("cuộc được tải lại trong lúc chờ trả lời (máy chủ đã lưu câu hỏi): câu hỏi không hiện hai lần", async () => {
    const asked = { ...old, id: "m8", text: "bài squat" }
    client.setQueryData(threadKey("t1"), { id: "t1", title: "cũ", messages: [old, asked], pendingReviews: [] })

    const thread = await ask("t1")

    expect(thread?.messages.map((m) => m.text)).toEqual(["cũ", "bài squat", "Chọn bài"])
  })

  it("gửi ảnh không gõ chữ ngay sau tin gửi video cũng không gõ chữ: vẫn hiện tin gửi ảnh", () => {
    const card = (kind: Card["kind"]): Card => ({ kind, exercises: null, picks: null, formCheck: null, review: null })
    const video = { ...old, id: "m8", text: "", card: card("VIDEOS") }
    client.setQueryData(threadKey("t1"), { id: "t1", title: "cũ", messages: [video], pendingReviews: [] })

    appendAnswer(client, answer, { text: "", card: card("PHOTO") }, false)

    const thread = client.getQueryData<ThreadDetail>(threadKey("t1"))
    expect(thread?.messages.map((m) => m.card?.kind ?? m.text)).toEqual(["VIDEOS", "PHOTO", "Chọn bài"])
  })

  it("cuộc cũ chưa tải được: không ghép vào chỗ trống, kẻo che mất các tin trước", async () => {
    expect(await ask("t1")).toBeUndefined()
  })
})
