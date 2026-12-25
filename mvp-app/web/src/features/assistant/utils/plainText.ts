/**
 * Prompt dặn trợ lý viết chữ thuần nhưng model đôi khi vẫn chèn markdown. Màn hình hiện nguyên văn câu trả lời,
 * nên phải bỏ dấu in đậm và dấu tiêu đề, không thì người dùng đọc thấy "**Thứ 5**".
 */
export function plainText(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#{1,6} +/gm, "")
}
