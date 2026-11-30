import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { CheckResult, Review } from "@/features/review/types"
import { FormCheckResultCard } from "./FormCheckResultCard"

afterEach(cleanup)

const depth: CheckResult = {
  id: "c1",
  code: null,
  name: "Ngồi đủ sâu",
  verdict: "FAIL",
  confidence: null,
  measured: JSON.stringify({
    view: "SAGITTAL",
    measure: "knee",
    moment: "PEAK",
    from: null,
    to: 100,
    warn: 5,
    values: [
      { rep: 1, value: 112 },
      { rep: 2, value: 118 },
    ],
    worst: { rep: 2, value: 118 },
  }),
  cueTextVi: "Hạ hông tới khi đùi song song sàn.",
  isPrimary: true,
}
const knees: CheckResult = {
  id: "c2",
  code: null,
  name: "Gối không chụm",
  verdict: "NOT_APPLICABLE",
  confidence: null,
  measured: JSON.stringify({ view: "FRONTAL" }),
  cueTextVi: "Chưa quay góc chính diện. Quay thêm góc này để chấm mục này.",
  isPrimary: false,
}

const review: Review = {
  id: "r1",
  exerciseId: "e1",
  exerciseName: "Bodyweight Squat",
  status: "DONE",
  rejectReason: null,
  error: null,
  createdAt: "2026-11-30T08:00:00Z",
  finishedAt: "2026-11-30T08:01:00Z",
  viewpoints: [],
  checks: [depth, knees],
  threadId: "t1",
  parentRequestId: null,
  clips: [
    { index: 1, view: "SAGITTAL", valid: true, reason: null, message: null },
    { index: 2, view: "UNKNOWN", valid: false, reason: "OUT_OF_FRAME", message: "Chưa thấy đủ người trong khung." },
  ],
  neededViews: ["SAGITTAL", "FRONTAL"],
}

function renderCard(r: Review, onSendMore = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FormCheckResultCard review={r} onSendMore={onSendMore} />
    </QueryClientProvider>,
  )
  return onSendMore
}

describe("FormCheckResultCard", () => {
  it("mục đã chấm có số đo và nút góp ý; mục thiếu góc ghi Chưa chấm, không có nút góp ý", () => {
    renderCard(review)
    const done = screen.getByText("Ngồi đủ sâu").closest("li")!
    expect(within(done).getByText(/118° ở rep 2/)).toBeInTheDocument()
    expect(within(done).getByRole("button", { name: /sai/i })).toBeInTheDocument()
    const na = screen.getByText("Gối không chụm").closest("li")!
    expect(within(na).getByText("Chưa chấm")).toBeInTheDocument()
    expect(within(na).queryByRole("button", { name: /sai/i })).not.toBeInTheDocument()
  })

  it("video lỗi hiện đúng câu nhắc của analyzer", () => {
    renderCard(review)
    expect(screen.getByText(/Video 2 chưa chấm được/)).toBeInTheDocument()
    expect(screen.getByText(/Chưa thấy đủ người trong khung\./)).toBeInTheDocument()
  })

  it("còn thiếu góc thì có Gửi thêm video, bấm mở ô chọn video của ô nhập", () => {
    const onSendMore = renderCard(review)
    fireEvent.click(screen.getByRole("button", { name: "Gửi thêm video" }))
    expect(onSendMore).toHaveBeenCalledTimes(1)
  })

  it("thẻ không phải đích gộp của ô nhập thì không có Gửi thêm video (code-reviewer 11-30 #3)", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FormCheckResultCard review={review} />
      </QueryClientProvider>,
    )
    expect(screen.queryByRole("button", { name: "Gửi thêm video" })).not.toBeInTheDocument()
  })

  it("đủ góc, không video lỗi thì không có Gửi thêm video", () => {
    renderCard({
      ...review,
      checks: [depth],
      clips: [review.clips![0]],
      neededViews: ["SAGITTAL"],
    })
    expect(screen.queryByRole("button", { name: "Gửi thêm video" })).not.toBeInTheDocument()
  })
})
