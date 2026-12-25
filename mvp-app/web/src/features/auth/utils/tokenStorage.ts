const ACCESS_KEY = "fitness.accessToken"
const REFRESH_KEY = "fitness.refreshToken"
const ACCESS_SAVED_AT_KEY = "fitness.accessSavedAt"
const USER_ID_KEY = "fitness.userId"
const ROLE_KEY = "fitness.role"
// Id cuộc trò chuyện trợ lý đang mở (features/assistant/utils/currentThread.ts). Nội dung lưu trên máy chủ.
export const ASSISTANT_KEY = "fitness.assistant.thread"
// Khoá cũ giữ cả cuộc trò chuyện trên máy, trước khi lưu trên máy chủ. Đăng xuất thì dọn luôn bản chép đó.
const OLD_ASSISTANT_KEY = "fitness.assistant"

// Khớp JwtIssuer.ACCESS_TOKEN_TTL (15 phút), trừ nửa phút cho request đang bay. Lệch với backend cũng không hỏng gì:
// client.ts vẫn gặp 401 thì làm mới như cũ.
const ACCESS_LIFETIME_MS = 14.5 * 60_000

export type StoredSession = { userId: string; role: string }

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY)
}

/**
 * Đếm từ lúc máy này nhận token, không đọc `exp` trong token: máy lệch giờ thì token vừa cấp cũng bị coi là hết hạn, và
 * lần gọi nào cũng đi làm mới. Phiên lưu từ bản cũ chưa có mốc này thì coi như còn hạn.
 */
export function isAccessTokenExpired(): boolean {
  const savedAt = localStorage.getItem(ACCESS_SAVED_AT_KEY)
  return savedAt !== null && Date.now() - Number(savedAt) > ACCESS_LIFETIME_MS
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY)
}

export function getStoredSession(): StoredSession | null {
  const userId = localStorage.getItem(USER_ID_KEY)
  const role = localStorage.getItem(ROLE_KEY)
  return userId && role ? { userId, role } : null
}

export function setSession(accessToken: string, refreshToken: string, userId: string, role: string): void {
  setTokens(accessToken, refreshToken)
  localStorage.setItem(USER_ID_KEY, userId)
  localStorage.setItem(ROLE_KEY, role)
}

/** Chỉ token đổi (sau refresh) — userId/role giữ nguyên, không cần set lại. */
export function setTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(ACCESS_KEY, accessToken)
  localStorage.setItem(ACCESS_SAVED_AT_KEY, String(Date.now()))
  localStorage.setItem(REFRESH_KEY, refreshToken)
}

export function clearSession(): void {
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(ACCESS_SAVED_AT_KEY)
  localStorage.removeItem(REFRESH_KEY)
  localStorage.removeItem(USER_ID_KEY)
  localStorage.removeItem(ROLE_KEY)
  localStorage.removeItem(ASSISTANT_KEY)
  localStorage.removeItem(OLD_ASSISTANT_KEY)
}
