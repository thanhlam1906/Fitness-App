import { resultView } from "@/features/assistant/utils/resultView"
import type { CheckResult, Review } from "@/features/review/types"

// resultView là logic chung web và mobile (web/src/features/assistant/utils): thẻ kết quả hai bên quyết theo nó.
const check = (id: string, verdict: string): CheckResult => ({
  id,
  code: null,
  name: id,
  verdict,
  confidence: null,
  measured: null,
  cueTextVi: null,
  isPrimary: false,
})

const base: Review = {
  id: "r1",
  exerciseId: "e1",
  exerciseName: "Bodyweight Squat",
  status: "DONE",
  rejectReason: null,
  error: null,
  createdAt: "2026-11-30T08:00:00Z",
  finishedAt: null,
  viewpoints: [],
  checks: [check("sau", "FAIL"), check("goi", "NOT_APPLICABLE")],
  threadId: "t1",
  parentRequestId: null,
  clips: [{ index: 1, view: "SAGITTAL", valid: true, reason: null, message: null }],
  neededViews: ["SAGITTAL", "FRONTAL"],
}

describe("thẻ kết quả chấm form", () => {
  it("thiếu góc: cho gửi thêm, mục chưa chấm không tính là có kết luận", () => {
    const v = resultView(base)
    expect(v.missing).toEqual(["FRONTAL"])
    expect(v.canSendMore).toBe(true)
    expect(v.graded.map((c) => c.id)).toEqual(["sau"])
    expect(v.overall).toBe("fix")
    expect(v.sendMoreLabel).toBe("Gửi thêm video")
  })

  it("video lỗi ở góc đủ: vẫn cho gửi thêm", () => {
    const v = resultView({
      ...base,
      neededViews: ["SAGITTAL"],
      clips: [...base.clips!, { index: 2, view: "UNKNOWN", valid: false, reason: "OUT_OF_FRAME", message: "x" }],
    })
    expect(v.missing).toEqual([])
    expect(v.badClips).toHaveLength(1)
    expect(v.canSendMore).toBe(true)
  })

  it("đủ góc, không video lỗi: không có nút gửi thêm", () => {
    const v = resultView({ ...base, neededViews: ["SAGITTAL"], checks: [check("sau", "PASS")] })
    expect(v.canSendMore).toBe(false)
    expect(v.overall).toBe("ok")
  })

  it("mọi video lỗi (bị từ chối): nút là Gửi lại video, không có nhãn chung", () => {
    const v = resultView({
      ...base,
      status: "REJECTED",
      checks: [],
      clips: [{ index: 1, view: "UNKNOWN", valid: false, reason: "UNREADABLE", message: "x" }],
    })
    expect(v.sendMoreLabel).toBe("Gửi lại video")
    expect(v.overall).toBeNull()
    expect(v.canSendMore).toBe(true)
  })
})
