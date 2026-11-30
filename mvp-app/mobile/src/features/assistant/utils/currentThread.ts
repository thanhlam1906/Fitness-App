import AsyncStorage from "@react-native-async-storage/async-storage"

/**
 * Id cuộc trò chuyện đang mở, bản mobile của currentThread.ts web: chuyển tab, tắt mở app vẫn thấy đúng cuộc đó.
 * Nội dung ở máy chủ (design-cham-form-chat-v1 §5.5). Đăng xuất thì AuthContext xoá, tài khoản khác không mở nhầm.
 *
 * AsyncStorage chỉ có hàm async, còn màn Trợ lý đọc đồng bộ qua useSyncExternalStore: mở app nạp lên bộ nhớ một lần
 * (app/_layout.tsx chờ), sau đó đọc bộ nhớ, ghi thì ghi bộ nhớ ngay rồi ghi xuống máy.
 */
const KEY = "fitness.assistant.thread"
// Khoá cũ giữ cả cuộc trò chuyện trên máy, trước khi lưu trên máy chủ: dọn khi mở app.
const OLD_KEY = "fitness.assistant"
const listeners = new Set<() => void>()
let current: string | null = null

export async function hydrateCurrentThread(): Promise<void> {
  try {
    current = await AsyncStorage.getItem(KEY)
    await AsyncStorage.removeItem(OLD_KEY)
  } catch {
    current = null
  }
}

export function getCurrentThread(): string | null {
  return current
}

export function setCurrentThread(id: string | null): void {
  current = id
  // Lỗi ghi máy không chặn trò chuyện: bộ nhớ vẫn đúng tới khi tắt app.
  void (id ? AsyncStorage.setItem(KEY, id) : AsyncStorage.removeItem(KEY)).catch(() => {})
  listeners.forEach((l) => l())
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
