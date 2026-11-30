import { describe, expect, it } from "vitest"
import type { Review } from "@/features/review/types"
import type { Card, Message } from "@/features/assistant/types"
import { videoTarget } from "./videoTarget"

const review = (over: Partial<Review>): Review => ({
  id: "r1",
  exerciseId: "squat",
  exerciseName: "Bodyweight Squat",
  status: "DONE",
  rejectReason: null,
  error: null,
  createdAt: "2026-11-30T08:00:00Z",
  finishedAt: null,
  viewpoints: [],
  checks: [],
  threadId: "t1",
  parentRequestId: null,
  clips: [{ index: 1, view: "SAGITTAL", valid: true, reason: null, message: null }],
  neededViews: ["SAGITTAL"],
  kind: "GRADE",
  ...over,
})
const card = (over: Partial<Card>): Card => ({
  kind: "GONE",
  exercises: null,
  picks: null,
  formCheck: null,
  review: null,
  ...over,
})
const msg = (c: Card | null, text = "", createdAt = "2026-11-30T09:00:00Z"): Message => ({
  id: Math.random().toString(),
  role: "ASSISTANT",
  text,
  sourceTitles: [],
  card: c,
  createdAt,
})
const start = msg(card({ kind: "FORM_CHECK_START", formCheck: { exerciseId: "pushup", nameEn: "Push-up", neededViews: [], filmingGuide: null } }))

describe("videoTarget", () => {
  it("cuộc mới, chưa có thẻ chấm form: chưa biết bài", () => {
    expect(videoTarget([msg(null, "RPE là gì")], [])).toBeNull()
  })

  it("thẻ hướng dẫn quay gần nhất: chấm bài đó", () => {
    expect(videoTarget([start, msg(null, "câu hỏi khác")], [])).toEqual({ exerciseId: "pushup" })
  })

  it("kết quả gần nhất còn thiếu góc: gộp với lần đó", () => {
    const missing = review({ neededViews: ["SAGITTAL", "FRONTAL"] })
    expect(videoTarget([start, msg(card({ kind: "FORM_CHECK_RESULT", review: missing }))], [])).toEqual({
      exerciseId: "squat",
      parentRequestId: "r1",
    })
  })

  it("kết quả gần nhất đủ góc: lần mới cùng bài", () => {
    expect(videoTarget([msg(card({ kind: "FORM_CHECK_RESULT", review: review({}) }))], [])).toEqual({
      exerciseId: "squat",
    })
  })

  it("thẻ chọn bài chưa bấm đứng sau thẻ cũ: chưa biết bài", () => {
    expect(videoTarget([start, msg(card({ kind: "EXERCISE_PICK", picks: [] }))], [])).toBeNull()
  })

  it("lần chấm đang chạy: lần mới cùng bài, không gộp vì chưa xong; lần nhận bài đang chạy không tính", () => {
    expect(videoTarget([], [review({ status: "PROCESSING", exerciseId: "lunge" })])).toEqual({ exerciseId: "lunge" })
    expect(videoTarget([], [review({ status: "PROCESSING", exerciseId: null, kind: "DETECT" })])).toBeNull()
  })

  it("thẻ hướng dẫn mới hơn lần chấm đang chạy: theo thẻ mới (code-reviewer 11-30 #7)", () => {
    const running = review({ status: "PROCESSING", exerciseId: "squat", createdAt: "2026-11-30T08:00:00Z" })
    expect(videoTarget([start], [running])).toEqual({ exerciseId: "pushup" })
  })
})
