import type { Config } from "tailwindcss"
import { colors, fontSize, radius } from "./src/theme"

export default {
  content: ["./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors,
      fontSize,
      borderRadius: radius,
      // Web dùng Tailwind 4, có sẵn mọi nửa bậc; bản 3 của app dừng ở 3.5, thiếu bậc nào là class đó bị bỏ qua.
      spacing: { "4.5": "1.125rem", "5.5": "1.375rem" },
    },
  },
} satisfies Config
