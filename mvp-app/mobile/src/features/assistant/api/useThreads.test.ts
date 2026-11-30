import { QueryClient } from "@tanstack/react-query"
import { api } from "~/api/client"
import { reviewCommentOptions } from "./useThreads"

jest.mock("~/api/client", () => ({ api: { post: jest.fn(), get: jest.fn() } }))
const post = api.post as jest.Mock

describe("tạo nhận xét sau khi chấm", () => {
  beforeEach(() => post.mockReset().mockResolvedValue({ id: "m1" }))

  it("gọi lại nhiều lần, kể cả cùng lúc, vẫn chỉ một lần gọi máy chủ", async () => {
    const client = new QueryClient()
    const options = reviewCommentOptions(client, "t1", "r1")
    await Promise.all([client.fetchQuery(options), client.fetchQuery(options)])
    await client.fetchQuery(options)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith("/assistant/threads/t1/reviews/r1/comment", {})
  })

  it("lần chấm khác thì gọi riêng", async () => {
    const client = new QueryClient()
    await client.fetchQuery(reviewCommentOptions(client, "t1", "r1"))
    await client.fetchQuery(reviewCommentOptions(client, "t1", "r2"))
    expect(post).toHaveBeenCalledTimes(2)
  })
})
