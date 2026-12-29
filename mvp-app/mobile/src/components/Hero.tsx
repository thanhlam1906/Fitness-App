import type { ReactNode } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"
import { cn } from "@/lib/cn"
import { useColors } from "~/lib/theme"

/**
 * Khối nền đậm có hình nhóm cơ (màn Lịch, xong buổi, chi tiết chương trình): bản mobile của class .hero-glow
 * web, sáng dần từ mép dưới lên nửa khối (kiểu D, duyệt 12-28). React Native không có gradient CSS nên vệt sáng
 * là một hình SVG nằm dưới nội dung. Tràn qua lề 20px hai bên như -mx-5 của web.
 */
export function HeroBlock({
  className,
  accessibilityLabel,
  glow = true,
  children,
}: {
  className?: string
  accessibilityLabel?: string
  /** Như web, màn xong buổi là nền phẳng: vệt sáng chỉ có ở Lịch và chi tiết chương trình. */
  glow?: boolean
  children: ReactNode
}) {
  const colors = useColors()
  // Stop của react-native-svg bỏ độ mờ trong rgba: tách ra stopOpacity, không thì đáy khối thành trắng đặc.
  const [, rgb, alpha] = /rgba\((.+),\s*([\d.]+)\)/.exec(colors["hero-glow"]) ?? []
  return (
    <View accessibilityLabel={accessibilityLabel} className={cn("-mx-5 overflow-hidden bg-hero-bg px-5", className)}>
      {glow && (
        <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 1 1">
          <Defs>
            <LinearGradient id="hero-glow" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={`rgb(${rgb})`} stopOpacity={Number(alpha)} />
              <Stop offset="0.5" stopColor={`rgb(${rgb})`} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="1" height="1" fill="url(#hero-glow)" />
        </Svg>
      )}
      {children}
    </View>
  )
}

/** Nhãn viền mảnh trên khối nền đậm, như HeroTag web. */
export function HeroTag({ children }: { children: ReactNode }) {
  return (
    <View className="rounded-full border border-hero-muted px-2.5 py-0.5">
      <Text className="text-xs font-semibold text-hero-fg">{children}</Text>
    </View>
  )
}

/** Nút chính trên nền đậm, như HERO_BUTTON web: màu nhấn của Đen trắng trùng màu nền khối nên dùng màu riêng. */
export function HeroButton({ onPress, children }: { onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="mt-4.5 min-h-[52px] items-center justify-center rounded-btn bg-hero-btn-bg active:opacity-80"
    >
      <Text className="text-base font-bold text-hero-btn-fg">{children}</Text>
    </Pressable>
  )
}
