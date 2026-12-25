/**
 * Mô tả chương trình do admin soạn là cả đoạn: chia buổi, cách tăng tạ, rồi "Hợp với …". Thẻ chọn chương trình trên điện
 * thoại chỉ cần biết hợp với ai: số buổi, dụng cụ và danh sách bài đã hiện riêng (người dùng chốt 12-25). Web hiện cả đoạn.
 */
export function fitFor(methodology: string | null): string | null {
  return methodology?.match(/Hợp với [^.]+/)?.[0] ?? null
}
