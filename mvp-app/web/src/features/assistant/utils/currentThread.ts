import { ASSISTANT_KEY } from "@/features/auth/utils/tokenStorage"

/**
 * Id cuộc trò chuyện đang mở, giữ trên máy để chuyển tab rồi quay lại vẫn thấy đúng cuộc đó (như quyết định 09-29).
 * Nội dung ở máy chủ. Đăng xuất thì clearSession xoá khoá này, tài khoản khác trên cùng máy không mở nhầm.
 */
const listeners = new Set<() => void>()

export function getCurrentThread(): string | null {
  return localStorage.getItem(ASSISTANT_KEY)
}

export function setCurrentThread(id: string | null): void {
  if (id) localStorage.setItem(ASSISTANT_KEY, id)
  else localStorage.removeItem(ASSISTANT_KEY)
  listeners.forEach((l) => l())
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
