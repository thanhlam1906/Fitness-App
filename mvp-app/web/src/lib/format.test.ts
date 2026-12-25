import { describe, expect, it } from "vitest"
import { formatDate, formatDateTime, formatDayMonth, formatDayMonthShort, formatEditedAt, formatKg, formatNumber } from "./format"

describe("formatKg", () => {
  it("bỏ số lẻ thừa với số nguyên", () => {
    expect(formatKg(60)).toBe("60 kg")
  })

  it("giữ 1 số lẻ với tải tạ đơn, dùng dấu phẩy kiểu Việt", () => {
    expect(formatKg(2.5)).toBe("2,5 kg")
  })

  it("giữ đủ mức tăng 1,25 kg: 36,3 kg thì không xếp được bánh tạ", () => {
    expect(formatKg(36.25)).toBe("36,25 kg")
    expect(formatKg(60.004)).toBe("60 kg")
  })

  it("null/undefined hiển thị gạch ngang, không phải NaN hay rỗng", () => {
    expect(formatKg(null)).toBe("—")
    expect(formatKg(undefined)).toBe("—")
  })
})

describe("formatNumber", () => {
  it("phân cách hàng nghìn cho tổng tải", () => {
    expect(formatNumber(4320)).toBe("4.320")
  })

  it("viết tay mà ra đúng như Intl", () => {
    for (const digits of [1, 2, 3]) {
      const intl = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits })
      const samples = [0, 0.1 + 0.2, 0.1 + 0.2 - 0.3, 1.005, 70.35, 999.96, 1234567.891, -2.5]
      for (let i = 0; i < 4000; i++) samples.push(i / 40, (i * 735) / 100)
      for (const n of samples) expect(formatNumber(n, digits)).toBe(intl.format(n))
    }
  })

  it("phần đuôi nhị phân của phép nhân không làm lệch số: 3 × 7,35 = 22,05", () => {
    expect(3 * 7.35).toBeLessThan(22.05)
    expect(formatNumber(3 * 7.35, 1)).toBe("22,1")
  })
})

describe("ngày", () => {
  it("viết tay mà ra đúng như Intl", () => {
    const date = new Intl.DateTimeFormat("vi-VN")
    const dayMonth = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short" })
    for (let day = 0; day < 400; day++) {
      const iso = new Date(Date.UTC(2026, 0, 1, day % 24, day % 60, day % 59) + day * 86_400_000).toISOString()
      expect(formatDate(iso)).toBe(date.format(new Date(iso)))
      expect(formatDateTime(iso)).toBe(new Date(iso).toLocaleString("vi-VN"))
      expect(formatDayMonth(iso)).toBe(dayMonth.format(new Date(iso)))
    }
  })

  it("nhãn biểu đồ ngắn: 26/11", () => {
    expect(formatDayMonthShort("2026-11-26")).toBe("26/11")
  })

  it("hôm nay thì ghi giờ, có số 0 đứng trước", () => {
    const today = new Date()
    today.setHours(9, 5)
    expect(formatEditedAt(today.toISOString())).toBe("09:05")
  })
})
