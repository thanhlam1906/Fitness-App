import { QueryClient } from "@tanstack/react-query"
import type { AskResponse, Card, Message, ThreadDetail } from "@/features/assistant/types"
import { api } from "~/api/client"
import { appendAnswer, reviewCommentOptions, threadKey } from "./useThreads"

jest.mock("~/api/client", () => ({ api: { post: jest.fn(), get: jest.fn() } }))
const post = api.post as jest.Mock
/** gcTime vô hạn: không để lại bộ hẹn giờ dọn dữ liệu giữ jest chạy thêm 5 phút. */
const newClient = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })

describe("tạo nhận xét sau khi chấm", () => {
  beforeEach(() => post.mockReset().mockResolvedValue({ id: "m1" }))

  it("gọi lại nhiều lần, kể cả cùng lúc, vẫn chỉ một lần gọi máy chủ", async () => {
    const client = newClient()
    const options = reviewCommentOptions(client, "t1", "r1")
    await Promise.all([client.fetchQuery(options), client.fetchQuery(options)])
    await client.fetchQuery(options)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith("/assistant/threads/t1/reviews/r1/comment", {})
  })

  it("nhận xét về là thay ngay vào chỗ thẻ đang chấm, không đợi tải lại cả cuộc", async () => {
    const client = newClient()
    client.setQueryData(threadKey("t1"), { id: "t1", title: "", messages: [], pendingReviews: [{ id: "r1" }, { id: "r2" }] })

    await client.fetchQuery(reviewCommentOptions(client, "t1", "r1"))

    expect(client.getQueryData(threadKey("t1"))).toMatchObject({ messages: [{ id: "m1" }], pendingReviews: [{ id: "r2" }] })
  })

  it("lần chấm khác thì gọi riêng", async () => {
    const client = newClient()
    await client.fetchQuery(reviewCommentOptions(client, "t1", "r1"))
    await client.fetchQuery(reviewCommentOptions(client, "t1", "r2"))
    expect(post).toHaveBeenCalledTimes(2)
  })
})

describe("ghép câu trả lời vào cuộc trò chuyện", () => {
  const card = (kind: Card["kind"]): Card => ({ kind, exercises: null, picks: null, formCheck: null, review: null })
  const message = (id: string, text: string, c: Card | null = null): Message => ({
    id,
    role: "USER",
    text,
    sourceTitles: [],
    card: c,
    createdAt: "",
  })
  const answer = { messageId: "m9", answer: "Chọn bài", threadId: "t1", sourceTitles: [], card: null } as unknown as AskResponse

  /** Chữ (hoặc loại thẻ) của các tin trong cuộc sau khi câu trả lời về. */
  function after(old: Message[] | null, question: { text: string; card: Card | null }, isNew = false) {
    const client = newClient()
    if (old) client.setQueryData(threadKey("t1"), { id: "t1", title: "cũ", messages: old, pendingReviews: [] })
    appendAnswer(client, answer, question, isNew)
    return client.getQueryData<ThreadDetail>(threadKey("t1"))?.messages.map((m) => m.card?.kind ?? m.text)
  }
  const question = { text: "bài squat", card: null }

  it("hiện ngay sau các tin cũ; cuộc mới thì có sẵn câu hỏi và câu trả lời", () => {
    expect(after([message("m1", "cũ")], question)).toEqual(["cũ", "bài squat", "Chọn bài"])
    expect(after(null, question, true)).toEqual(["bài squat", "Chọn bài"])
  })

  it("cuộc được tải lại trong lúc chờ (máy chủ đã lưu câu hỏi): câu hỏi không hiện hai lần", () => {
    expect(after([message("m1", "cũ"), message("m8", "bài squat")], question)).toEqual(["cũ", "bài squat", "Chọn bài"])
  })

  it("gửi ảnh không gõ chữ ngay sau tin gửi video cũng không gõ chữ: vẫn hiện tin gửi ảnh", () => {
    expect(after([message("m8", "", card("VIDEOS"))], { text: "", card: card("PHOTO") })).toEqual(["VIDEOS", "PHOTO", "Chọn bài"])
  })

  it("cuộc cũ chưa tải được: không ghép vào chỗ trống, kẻo che mất các tin trước", () => {
    expect(after(null, question)).toBeUndefined()
  })
})
