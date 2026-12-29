import type { Config } from "tailwindcss"
import { colorVars, fontSize, radiusVars } from "./src/theme"

export default {
  content: ["./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      // Màu và bo góc đọc biến CSS gán ở gốc app (src/lib/theme.tsx): đổi giao diện không phải dựng lại class.
      colors: colorVars,
      fontSize,
      borderRadius: radiusVars,
      // Web dùng Tailwind 4, có sẵn mọi nửa bậc; bản 3 của app dừng ở 3.5, thiếu bậc nào là class đó bị bỏ qua.
      spacing: { "4.5": "1.125rem", "5.5": "1.375rem" },
    },
  },
} satisfies Config
