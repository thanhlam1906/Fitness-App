import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FormCheckStartCard } from "./FormCheckStartCard"

const api = vi.hoisted(() => ({ get: vi.fn(), uploadForm: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

afterEach(cleanup)
beforeEach(() => {
  vi.resetAllMocks()
  api.uploadForm.mockResolvedValue({ id: "r1" })
})

const MB = 1024 * 1024
function video(name: string, size: number) {
  const f = new File(["x"], name, { type: "video/mp4" })
  Object.defineProperty(f, "size", { value: size })
  return f
}

function renderCard() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FormCheckStartCard
        threadId="t1"
        formCheck={{ exerciseId: "e1", nameEn: "Bodyweight Squat", neededViews: ["SAGITTAL", "FRONTAL"], filmingGuide: null }}
      />
    </QueryClientProvider>,
  )
  return screen.getByLabelText("Chọn video") as HTMLInputElement
}

describe("FormCheckStartCard", () => {
  it("hiện góc cần quay của bài", () => {
    renderCard()
    expect(screen.getByText("Bài này cần 2 góc quay, mỗi góc một video.")).toBeInTheDocument()
    expect(screen.getByText("Ngang")).toBeInTheDocument()
    expect(screen.getByText("Chính diện")).toBeInTheDocument()
  })

  it("chưa tích đồng ý thì không chọn được video", () => {
    const input = renderCard()
    expect(input).toBeDisabled()
    fireEvent.click(screen.getByRole("checkbox"))
    expect(input).toBeEnabled()
  })

  it("video quá 60 MB thì báo, không gửi", () => {
    const input = renderCard()
    fireEvent.click(screen.getByRole("checkbox"))
    fireEvent.change(input, { target: { files: [video("to.mp4", 61 * MB)] } })
    expect(screen.getByRole("alert")).toHaveTextContent("quá 60 MB")
    expect(api.uploadForm).not.toHaveBeenCalled()
  })

  it("quá 3 video thì báo, không gửi", () => {
    const input = renderCard()
    fireEvent.click(screen.getByRole("checkbox"))
    fireEvent.change(input, { target: { files: [1, 2, 3, 4].map((i) => video(`${i}.mp4`, MB)) } })
    expect(screen.getByRole("alert")).toHaveTextContent("tối đa 3 video")
    expect(api.uploadForm).not.toHaveBeenCalled()
  })

  it("chọn video hợp lệ thì gửi ngay, kèm cuộc trò chuyện và đồng ý", async () => {
    const input = renderCard()
    fireEvent.click(screen.getByRole("checkbox"))
    fireEvent.change(input, { target: { files: [video("ngang.mp4", 5 * MB)] } })
    await waitFor(() => expect(api.uploadForm).toHaveBeenCalledTimes(1))
    const path = api.uploadForm.mock.calls[0][0] as string
    const query = new URLSearchParams(path.split("?")[1])
    expect(query.get("threadId")).toBe("t1")
    expect(query.get("exerciseId")).toBe("e1")
    expect(query.get("optIn")).toBe("true")
    expect(query.has("parentRequestId")).toBe(false)
  })
})
