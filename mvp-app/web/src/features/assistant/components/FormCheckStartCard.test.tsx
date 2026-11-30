import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { FormCheckStartCard } from "./FormCheckStartCard"

afterEach(cleanup)

describe("FormCheckStartCard", () => {
  it("hiện góc cần quay của bài, không còn ô đồng ý hay nút chọn video", () => {
    render(
      <FormCheckStartCard
        formCheck={{ exerciseId: "e1", nameEn: "Bodyweight Squat", neededViews: ["SAGITTAL", "FRONTAL"], filmingGuide: null }}
      />,
    )
    expect(screen.getByText("Bài này cần 2 góc quay, mỗi góc một video.")).toBeInTheDocument()
    expect(screen.getByText("Ngang")).toBeInTheDocument()
    expect(screen.getByText("Chính diện")).toBeInTheDocument()
    // Video gửi ở ô nhập (design-nhan-bai-video-v1): thẻ chỉ còn hướng dẫn quay.
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    expect(screen.queryByLabelText("Chọn video")).not.toBeInTheDocument()
  })
})
