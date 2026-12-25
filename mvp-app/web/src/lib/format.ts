/**
 * Số và ngày kiểu Việt Nam, viết tay chứ không dùng Intl: bộ Intl đầu tiên của mỗi lần mở trang mất khoảng 100 ms trên máy
 * yếu để nạp dữ liệu ngôn ngữ (đo 12-24), mà màn nào cũng có số. format.test.ts so kết quả với Intl.
 */

/** Chấm hàng nghìn, phẩy thập phân, làm tròn còn tối đa `digits` số lẻ, bỏ số 0 thừa: "4.320", "2,5". */
export function formatNumber(value: number, digits = 3): string {
  const unit = 10 ** digits
  // toPrecision bỏ phần đuôi nhị phân: 1.005 × 100 ra 100,49999999999999, làm tròn thẳng thì xuống 1 thay vì 1,01.
  const [int, frac] = String(Math.round(+(Math.abs(value) * unit).toPrecision(15)) / unit).split(".")
  const text = int.replace(/\B(?=(\d{3})+$)/g, ".") + (frac ? `,${frac}` : "")
  return value < 0 && text !== "0" ? `-${text}` : text
}

/** Hiển thị số kg: bỏ số lẻ thừa, giữ tới 2 số lẻ vì có bài tăng 1,25 kg mỗi lần (Overhead Press). */
export function formatKg(kg: number | null | undefined): string {
  if (kg === null || kg === undefined) return "—"
  return `${formatNumber(kg, 2)} kg`
}

/** "7/9/2026" từ ISO instant hoặc ISO date, theo giờ của máy. */
export function formatDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`
}

const twoDigits = (n: number) => String(n).padStart(2, "0")

/** "14:02:09 7/9/2026" — cột thời gian của nhật ký quản trị. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  return `${[d.getHours(), d.getMinutes(), d.getSeconds()].map(twoDigits).join(":")} ${formatDate(iso)}`
}

/** "sửa 14:02" nếu là hôm nay, "sửa 12 thg 9" nếu khác ngày — dòng phụ ở màn 12. */
export function formatEditedAt(iso: string): string {
  const at = new Date(iso)
  const sameDay = at.toDateString() === new Date().toDateString()
  return sameDay ? `${twoDigits(at.getHours())}:${twoDigits(at.getMinutes())}` : formatDayMonth(iso)
}

/** "19 thg 9" — nhãn ngày ngắn dùng ở đầu màn kết buổi và kết quả chấm. */
export function formatDayMonth(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()} thg ${d.getMonth() + 1}`
}

/** "26/11": nhãn dưới biểu đồ. Mỗi cột chỉ rộng cỡ 30 px, "26 thg 11" bị cắt hoặc đè lên nhau. */
export function formatDayMonthShort(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()}/${d.getMonth() + 1}`
}
