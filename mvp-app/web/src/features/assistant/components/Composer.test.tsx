import { createRef } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Message } from "@/features/assistant/types"
import { Composer } from "./Composer"

const api = vi.hoisted(() => ({ get: vi.fn(), uploadForm: vi.fn(), postForm: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))
const thread = vi.hoisted(() => ({ current: null as string | null }))
vi.mock("@/features/assistant/utils/currentThread", () => ({
  getCurrentThread: () => thread.current,
  setCurrentThread: (id: string | null) => (thread.current = id),
}))

afterEach(cleanup)
beforeEach(() => {
  vi.resetAllMocks()
  thread.current = null
  api.uploadForm.mockResolvedValue({ id: "r1" })
})

const MB = 1024 * 1024
function image(name: string, size: number) {
  const f = new File(["x"], name, { type: "image/jpeg" })
  Object.defineProperty(f, "size", { value: size })
  return f
}
function video(name: string, size: number) {
  const f = new File(["x"], name, { type: "video/mp4" })
  Object.defineProperty(f, "size", { value: size })
  return f
}

const startCard: Message = {
  id: "m1",
  role: "ASSISTANT",
  text: "",
  sourceTitles: [],
  card: {
    kind: "FORM_CHECK_START",
    exercises: null,
    picks: null,
    formCheck: { exerciseId: "e1", nameEn: "Push-up", neededViews: [], filmingGuide: null },
    review: null,
  },
  createdAt: "",
}

function renderComposer({ currentId = null as string | null, messages = [] as Message[], onAsk = vi.fn() } = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Composer
        currentId={currentId}
        messages={messages}
        pendingReviews={[]}
        asking={false}
        ready
        onAsk={onAsk}
        fileRef={createRef<HTMLInputElement>()}
      />
    </QueryClientProvider>,
  )
  return { input: screen.getByLabelText("Chọn ảnh hoặc video") as HTMLInputElement, onAsk }
}

function sentQuery() {
  return new URLSearchParams((api.uploadForm.mock.calls[0][0] as string).split("?")[1])
}

describe("Composer", () => {
  it("không có ô đồng ý; chọn video thì hiện trên ô nhập, bỏ được từng video", () => {
    const { input } = renderComposer()
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    fireEvent.change(input, { target: { files: [video("a.mp4", 5 * MB), video("b.mp4", 5 * MB)] } })
    fireEvent.click(screen.getByRole("button", { name: "Bỏ a.mp4" }))
    expect(screen.queryByText("a.mp4")).not.toBeInTheDocument()
    expect(screen.getByText("b.mp4")).toBeInTheDocument()
    expect(api.uploadForm).not.toHaveBeenCalled()
  })

  it("video quá 60 MB hay quá 3 video thì báo, không thêm", () => {
    const { input } = renderComposer()
    fireEvent.change(input, { target: { files: [video("to.mp4", 61 * MB)] } })
    expect(screen.getByRole("alert")).toHaveTextContent("quá 60 MB")
    fireEvent.change(input, { target: { files: [1, 2, 3, 4].map((i) => video(`${i}.mp4`, MB)) } })
    expect(screen.getByRole("alert")).toHaveTextContent("tối đa 3 video")
    expect(screen.queryByText("1.mp4")).not.toBeInTheDocument()
  })

  it("cuộc mới chưa biết bài: gửi video kèm chữ, không kèm bài, tự tạo id cuộc rồi mở cuộc đó", async () => {
    const { input, onAsk } = renderComposer()
    fireEvent.change(input, { target: { files: [video("a.mp4", 5 * MB)] } })
    fireEvent.change(screen.getByLabelText("Câu hỏi"), { target: { value: "nhận xét giúp tôi" } })
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }))

    await waitFor(() => expect(api.uploadForm).toHaveBeenCalledTimes(1))
    const q = sentQuery()
    expect(q.has("exerciseId")).toBe(false)
    // Chữ gõ kèm đi trong thân request, không trên URL (code-reviewer 11-30 #4).
    expect(q.has("note")).toBe(false)
    expect((api.uploadForm.mock.calls[0][1] as FormData).get("note")).toBe("nhận xét giúp tôi")
    expect(q.get("optIn")).toBe("true")
    await waitFor(() => expect(thread.current).toBe(q.get("threadId")))
    expect(onAsk).not.toHaveBeenCalled()
  })

  it("cuộc đang mở thẻ hướng dẫn quay: gửi video cho đúng bài đó", async () => {
    thread.current = "t1"
    const { input } = renderComposer({ currentId: "t1", messages: [startCard] })
    fireEvent.change(input, { target: { files: [video("a.mp4", 5 * MB)] } })
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }))

    await waitFor(() => expect(api.uploadForm).toHaveBeenCalledTimes(1))
    expect(sentQuery().get("exerciseId")).toBe("e1")
    expect(sentQuery().get("threadId")).toBe("t1")
  })

  it("không có video thì hỏi trợ lý như thường", () => {
    const { onAsk } = renderComposer()
    fireEvent.change(screen.getByLabelText("Câu hỏi"), { target: { value: " RPE là gì? " } })
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }))
    expect(onAsk).toHaveBeenCalledWith("RPE là gì?")
    expect(api.uploadForm).not.toHaveBeenCalled()
  })

  // Ảnh món ăn (design-thuc-don-v1 §8.1): cùng nút kẹp giấy, một ảnh mỗi lần, tối đa 8 MB, không trộn với video.
  it("ảnh quá 8 MB, nhiều ảnh, hay trộn với video thì báo", () => {
    const { input } = renderComposer()
    fireEvent.change(input, { target: { files: [image("to.jpg", 9 * MB)] } })
    expect(screen.getByRole("alert")).toHaveTextContent("Ảnh tối đa 8 MB")
    fireEvent.change(input, { target: { files: [image("a.jpg", MB), image("b.jpg", MB)] } })
    expect(screen.getByRole("alert")).toHaveTextContent("Mỗi lần gửi một ảnh")
    fireEvent.change(input, { target: { files: [video("a.mp4", MB)] } })
    fireEvent.change(input, { target: { files: [image("c.jpg", MB)] } })
    expect(screen.getByRole("alert")).toHaveTextContent("Gửi ảnh hoặc video, không gửi cùng lúc")
    expect(screen.queryByText("c.jpg")).not.toBeInTheDocument()
  })

  it("gửi ảnh: chữ và id cuộc trong thân request, mở cuộc đó", async () => {
    api.postForm.mockResolvedValue({ threadId: "x" })
    const { input, onAsk } = renderComposer()
    fireEvent.change(input, { target: { files: [image("pho.jpg", 2 * MB)] } })
    fireEvent.change(screen.getByLabelText("Câu hỏi"), { target: { value: "trưa nay" } })
    fireEvent.click(screen.getByRole("button", { name: "Gửi" }))

    await waitFor(() => expect(api.postForm).toHaveBeenCalledTimes(1))
    const [path, form] = api.postForm.mock.calls[0] as [string, FormData]
    expect(path).toBe("/assistant/photos")
    expect(form.get("note")).toBe("trưa nay")
    expect((form.get("image") as File).name).toBe("pho.jpg")
    await waitFor(() => expect(thread.current).toBe(form.get("threadId")))
    expect(api.uploadForm).not.toHaveBeenCalled()
    expect(onAsk).not.toHaveBeenCalled()
  })
})
