/**
 * Id cho cuộc trò chuyện mới khi tin đầu là video (máy chủ tạo cuộc với đúng id này). Không dùng crypto.randomUUID:
 * Hermes (mobile) không có, trình duyệt chỉ có ở https/localhost. Dùng chung web và mobile qua alias @/.
 * ponytail: Math.random không dùng để giữ bí mật được; id trùng cuộc của người khác thì máy chủ trả 404, không lộ gì.
 */
export function newThreadId(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16)
  })
}
