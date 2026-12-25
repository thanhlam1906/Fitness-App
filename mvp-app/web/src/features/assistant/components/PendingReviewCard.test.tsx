import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { threadKey } from "@/features/assistant/api/useThreads"
import type { ThreadDetail } from "@/features/assistant/types"
import type { Review } from "@/features/review/types"
import { PendingReviewCard } from "./PendingReviewCard"

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

afterEach(cleanup)
beforeEach(() => vi.resetAllMocks())

const base: Review = {
  id: "r1",
  exerciseId: "e1",
  exerciseName: "Bodyweight Squat",
  status: "PROCESSING",
  rejectReason: null,
  error: null,
  createdAt: new Date().toISOString(),
  finishedAt: null,
  viewpoints: [],
  checks: [],
  threadId: "t1",
  parentRequestId: null,
  clips: null,
  neededViews: ["SAGITTAL"],
}

function renderCard(review: Review) {
  const client = new QueryClient()
  const ui = () => (
    <QueryClientProvider client={client}>
      <PendingReviewCard threadId="t1" review={review} />
    </QueryClientProvider>
  )
  const view = render(ui())
  return { client, rerender: () => view.rerender(ui()) }
}

describe("PendingReviewCard", () => {
  it("đang chấm: hiện vạch quét, chưa gọi nhận xét", async () => {
    api.get.mockResolvedValue(base)
    renderCard(base)
    expect(screen.getByRole("status", { name: "Đang chấm" })).toBeInTheDocument()
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(api.post).not.toHaveBeenCalled()
  })

  it("chấm xong: gọi tạo nhận xét đúng một lần dù dựng lại", async () => {
    const done = { ...base, status: "DONE" as const }
    api.get.mockResolvedValue(done)
    api.post.mockResolvedValue({ id: "m1" })
    const { rerender } = renderCard(done)
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    rerender()
    rerender()
    await new Promise((r) => setTimeout(r, 20))
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith("/assistant/threads/t1/reviews/r1/comment", {})
  })

  it("nhận xét về: vào cuộc trò chuyện thay thẻ đang chấm ngay, không chờ tải lại cả cuộc", async () => {
    const done = { ...base, status: "DONE" as const }
    api.get.mockReturnValue(new Promise(() => {}))
    let reply!: (message: unknown) => void
    api.post.mockReturnValue(new Promise((ok) => (reply = ok)))
    const { client } = renderCard(done)
    client.setQueryData(threadKey("t1"), { id: "t1", title: "", messages: [], pendingReviews: [done] })
    await waitFor(() => expect(api.post).toHaveBeenCalled())

    reply({ id: "m1", text: "Gối chưa đủ sâu" })

    await waitFor(() =>
      expect(client.getQueryData<ThreadDetail>(threadKey("t1"))).toMatchObject({
        messages: [{ id: "m1" }],
        pendingReviews: [],
      }),
    )
  })

  it("chấm lỗi: báo lỗi, không gọi nhận xét", async () => {
    const failed = { ...base, status: "FAILED" as const, error: "Analyzer dừng giữa chừng" }
    api.get.mockResolvedValue(failed)
    renderCard(failed)
    expect(await screen.findByText("Chấm không thành công")).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })
})
