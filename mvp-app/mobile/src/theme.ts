// Chép từ web/src/styles/index.css: hai giao diện cùng tên token để class web chép sang được (bg-surface…).
// Sửa token thì sửa cả hai nơi. File này còn được tailwind.config.ts đọc lúc dựng nên không import gì của React Native.

export type Theme = "den-trang" | "toi"

/** Đen trắng (mặc định, người dùng chốt 12-28): giá trị @theme và :root của web. */
const denTrang = {
  bg: "#ffffff",
  surface: "#f5f5f5",
  "surface-2": "#ebebeb",
  border: "#e5e5e5",
  text: "#111111",
  "text-muted": "#707072",
  accent: "#111111",
  "accent-fg": "#ffffff",
  success: "#007d48",
  warn: "#9a6700",
  danger: "#d30005",
  "accent-tint": "rgba(17, 17, 17, 0.07)",
  "success-tint": "rgba(0, 125, 72, 0.12)",
  "warn-tint": "rgba(154, 103, 0, 0.14)",
  "danger-tint": "rgba(211, 0, 5, 0.1)",
  glass: "rgba(255, 255, 255, 0.86)",
  "glass-border": "rgba(0, 0, 0, 0.06)",
  "load-up": "#007d48",
  // Khối nền đậm có hình nhóm cơ (màn Lịch, xong buổi, chi tiết chương trình) và chữ, nút nằm trên nó.
  "hero-bg": "#111111",
  "hero-fg": "#ffffff",
  "hero-muted": "#9a9a9a",
  "hero-glow": "rgba(255, 255, 255, 0.16)",
  "hero-btn-bg": "#ffffff",
  "hero-btn-fg": "#111111",
  "hero-num": "#ffffff",
  "hero-up": "#007d48",
  // Mức tô cơ: muscle-0 cơ không tập, 1 cơ phụ, 2 cơ chính; heat-1..3 đậm dần theo số set 7 ngày.
  "muscle-0": "#5c5c5c",
  "muscle-1": "#b3b3b3",
  "muscle-2": "#ffffff",
  "heat-1": "#8c8c8c",
  "heat-2": "#c6c6c6",
  "heat-3": "#ffffff",
  "muscle-dot": "#ffffff",
}

export type Colors = Record<keyof typeof denTrang, string>

/** Tối: bộ màu app dùng trước 12-28. heat-1, heat-2 là color-mix của web tính sẵn (35% và 65% accent trên hero-bg). */
const toi: Colors = {
  bg: "#0a0c0e",
  surface: "#14181b",
  "surface-2": "#1d2226",
  border: "#2a3136",
  text: "#e8edef",
  "text-muted": "#8d9aa1",
  accent: "#b8ff3c",
  "accent-fg": "#0a0c0e",
  success: "#2fbf71",
  warn: "#f5b544",
  danger: "#f2635f",
  "accent-tint": "rgba(184, 255, 60, 0.16)",
  "success-tint": "rgba(47, 191, 113, 0.16)",
  "warn-tint": "rgba(245, 181, 68, 0.16)",
  "danger-tint": "rgba(242, 99, 95, 0.16)",
  glass: "rgba(20, 24, 27, 0.62)",
  "glass-border": "rgba(255, 255, 255, 0.08)",
  "load-up": "#b8ff3c",
  "hero-bg": "#14181b",
  "hero-fg": "#e8edef",
  "hero-muted": "#8d9aa1",
  "hero-glow": "rgba(255, 255, 255, 0.12)",
  "hero-btn-bg": "#b8ff3c",
  "hero-btn-fg": "#0a0c0e",
  "hero-num": "#b8ff3c",
  "hero-up": "#0a0c0e",
  "muscle-0": "#4a555c",
  "muscle-1": "#8b979e",
  "muscle-2": "#b8ff3c",
  "heat-1": "#4d6927",
  "heat-2": "#7fae30",
  "heat-3": "#b8ff3c",
  "muscle-dot": "#b8ff3c",
}

export const palettes: Record<Theme, Colors> = { "den-trang": denTrang, toi }

/** Bo góc theo giao diện: Đen trắng thẻ gần vuông, nút tròn hẳn; Tối bo như cũ. */
export const radii: Record<Theme, Record<"sm" | "md" | "lg" | "btn", number>> = {
  "den-trang": { sm: 4, md: 8, lg: 8, btn: 999 },
  toi: { sm: 6, md: 10, lg: 14, btn: 10 },
}

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i

/**
 * Biến CSS cho NativeWind, gán ở gốc app theo giao diện đang chọn. Màu hex ghi dạng "r g b" để class có độ mờ
 * (border-warn/30) vẫn chạy; màu đã có sẵn độ mờ (tint, glass) ghi nguyên.
 */
export function cssVars(theme: Theme): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(palettes[theme])) {
    const m = HEX.exec(v)
    out[`--color-${k}`] = m ? m.slice(1).map((h) => parseInt(h, 16)).join(" ") : v
  }
  for (const [k, v] of Object.entries(radii[theme])) out[`--radius-${k}`] = `${v}px`
  return out
}

/** Màu cho tailwind.config: class bg-surface đọc biến của giao diện đang chọn. */
export const colorVars = Object.fromEntries(
  Object.entries(denTrang).map(([k, v]) => [
    k,
    HEX.test(v) ? `rgb(var(--color-${k}) / <alpha-value>)` : `var(--color-${k})`,
  ]),
)
export const radiusVars = { sm: "var(--radius-sm)", md: "var(--radius-md)", lg: "var(--radius-lg)", btn: "var(--radius-btn)" }

export const fontSize = { xs: "12px", sm: "14px", base: "16px", lg: "20px", "2xl": "32px", load: "64px" }
