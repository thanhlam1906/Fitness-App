import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Exercise } from "@/features/exercise/types"
import { ExerciseListPanel } from "./ExerciseListPanel"

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  api,
}))

const exercise = (nameEn: string, state: "ACTIVE" | "DRAFT" | "DELETED"): Exercise => ({
  id: nameEn,
  slug: nameEn,
  nameEn,
  nameVi: null,
  muscleGroups: ["QUADS"],
  equipment: [],
  description: null,
  filmingGuide: null,
  analyzable: false,
  active: state === "ACTIVE",
  draft: state === "DRAFT",
  stepsVi: [],
  mistakesVi: [],
  formCheckCount: 0,
  checkViews: [],
  hasStillImage: true,
  hasAnimatedImage: false,
  updatedAt: "2026-10-10T00:00:00Z",
})

beforeEach(() => {
  api.get.mockResolvedValue([exercise("Squat", "ACTIVE"), exercise("Calf Raise", "DRAFT"), exercise("Old Press", "DELETED")])
})

afterEach(cleanup)

function renderPanel() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ExerciseListPanel />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe("ExerciseListPanel: bài chưa duyệt và đã xoá", () => {
  it("bài chưa duyệt có nhãn Chưa duyệt, không bị gọi là đã tắt; chỉ bài đã xoá mới đã tắt", async () => {
    renderPanel()
    const draftRow = (await screen.findByText("Calf Raise")).closest("a")!
    expect(draftRow).toHaveTextContent("Chưa duyệt")
    expect(draftRow).not.toHaveTextContent("đã tắt")
    expect(screen.getByText("Old Press").closest("a")).toHaveTextContent("đã tắt")
    expect(screen.getByText("Squat").closest("a")).not.toHaveTextContent(/Chưa duyệt|đã tắt/)
  })

  it("gõ không dấu vẫn ra bài có tên Việt có dấu", async () => {
    api.get.mockResolvedValue([{ ...exercise("Bench Press", "ACTIVE"), nameVi: "Đẩy ngực" }, exercise("Squat", "ACTIVE")])
    renderPanel()
    await screen.findByText("Bench Press")

    fireEvent.change(screen.getByPlaceholderText("Tìm bài"), { target: { value: "day nguc" } })
    expect(screen.getByText("Bench Press")).toBeInTheDocument()
    expect(screen.queryByText("Squat")).not.toBeInTheDocument()
  })

  it("thư viện dài chỉ vẽ 100 dòng đầu, cuộn gần hết thì vẽ tiếp, tìm vẫn thấy bài chưa vẽ", async () => {
    api.get.mockResolvedValue(Array.from({ length: 250 }, (_, i) => exercise(`Bài ${i}`, "ACTIVE")))
    renderPanel()
    await screen.findByText("Bài 0")
    expect(screen.getAllByText(/^Bài \d+$/)).toHaveLength(100)

    // jsdom không dàn trang nên mọi chiều cao là 0: cuộn là coi như đã tới cuối.
    fireEvent.scroll(screen.getByText("Bài 0").closest("a")!.parentElement!)
    expect(screen.getAllByText(/^Bài \d+$/)).toHaveLength(200)

    fireEvent.change(screen.getByPlaceholderText("Tìm bài"), { target: { value: "bai 249" } })
    expect(screen.getByText("Bài 249")).toBeInTheDocument()
  })

  it("lọc Chưa duyệt chỉ còn bài chưa duyệt; lọc Đã xoá chỉ còn bài đã xoá", async () => {
    renderPanel()
    await screen.findByText("Calf Raise")

    fireEvent.click(screen.getByRole("button", { name: "Chưa duyệt 1" }))
    expect(screen.getByText("Calf Raise")).toBeInTheDocument()
    expect(screen.queryByText("Squat")).not.toBeInTheDocument()
    expect(screen.queryByText("Old Press")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Đã xoá 1" }))
    expect(screen.getByText("Old Press")).toBeInTheDocument()
    expect(screen.queryByText("Squat")).not.toBeInTheDocument()
    expect(screen.queryByText("Calf Raise")).not.toBeInTheDocument()
  })
})
