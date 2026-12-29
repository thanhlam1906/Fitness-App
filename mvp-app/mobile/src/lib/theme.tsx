import { useSyncExternalStore, type ReactNode } from "react"
import { Appearance, View } from "react-native"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { vars } from "nativewind"
import { cssVars, palettes, type Colors, type Theme } from "~/theme"

/**
 * Giao diện app, bản mobile của features/profile/utils/theme.ts web: Đen trắng mặc định, Tối là bộ màu cũ, đổi ở
 * Cài đặt. Lưu trên máy vì là ý thích theo máy, không phải dữ liệu tài khoản. Nạp lên bộ nhớ lúc mở app
 * (app/_layout.tsx chờ) rồi đọc đồng bộ như currentThread.ts, nên khung đầu tiên đã đúng màu.
 */
const KEY = "giao-dien"
const listeners = new Set<() => void>()
let current: Theme = "den-trang"

// Tính một lần cho mỗi giao diện: gốc app vẽ lại thì không dựng lại object biến.
const VARS = { "den-trang": vars(cssVars("den-trang")), toi: vars(cssVars("toi")) }

/** Hộp thoại, bàn phím Android theo giao diện của app, không theo máy (bộ màu ngày/đêm khai ở app.config.js). */
function applySystemUi(theme: Theme) {
  Appearance.setColorScheme(theme === "toi" ? "dark" : "light")
}

export async function hydrateTheme(): Promise<void> {
  try {
    current = (await AsyncStorage.getItem(KEY)) === "toi" ? "toi" : "den-trang"
  } catch {
    current = "den-trang"
  }
  applySystemUi(current)
}

export function setTheme(theme: Theme): void {
  current = theme
  applySystemUi(theme)
  // Lỗi ghi máy không chặn đổi màu: lần mở app sau quay về mặc định.
  void (theme === "toi" ? AsyncStorage.setItem(KEY, "toi") : AsyncStorage.removeItem(KEY)).catch(() => {})
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => current)
}

/** Màu của giao diện đang chọn cho chỗ không dùng class được (màu icon, Svg, thanh tab). */
export function useColors(): Colors {
  return palettes[useTheme()]
}

/** Gốc app: gán biến màu cho mọi class bên dưới. */
export function ThemeRoot({ children }: { children: ReactNode }) {
  const theme = useTheme()
  return <View style={[{ flex: 1, backgroundColor: palettes[theme].bg }, VARS[theme]]}>{children}</View>
}
