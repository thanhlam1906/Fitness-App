import { fitFor } from "./fitFor"

describe("fitFor", () => {
  it("đoạn mô tả dài: chỉ lấy câu chương trình hợp với ai", () => {
    expect(
      fitFor(
        "Toàn thân mỗi buổi, hai buổi A/B luân phiên. Tăng tải tuyến tính: đủ rep mọi set là tăng buổi sau. Hợp với người mới và người quay lại sau nghỉ dài.",
      ),
    ).toBe("Hợp với người mới và người quay lại sau nghỉ dài")
  })

  it("admin không viết câu đó thì không hiện gì, không đổ cả đoạn ra thẻ", () => {
    expect(fitFor("Double progression. Chu kỳ 4 buổi.")).toBeNull()
    expect(fitFor(null)).toBeNull()
  })
})
