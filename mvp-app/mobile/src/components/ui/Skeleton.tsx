import { useState } from "react"
import { Animated, StyleSheet, View } from "react-native"
import { useReducedMotion } from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg"
import { cn } from "@/lib/cn"
import { useLoop } from "~/lib/useLoop"
import { useColors } from "~/lib/theme"

/**
 * Khối xám có vệt sáng lướt, giữ chỗ cho nội dung đang tải — bản mobile của
 * web/src/components/ui/skeleton.tsx. Đặt kích thước bằng className.
 * Vệt sáng là một dải gradient SVG chạy ngang: NativeWind không có background-position để làm như web.
 */
export function Skeleton({ className }: { className?: string }) {
  const colors = useColors()
  const [width, setWidth] = useState(0)
  const x = useLoop(1500)
  const reduced = useReducedMotion()
  const shine = { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-width, width] }) }] }

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      className={cn("overflow-hidden rounded-[10px] bg-surface-2", className)}
    >
      {!reduced && width > 0 && (
        <Animated.View style={[StyleSheet.absoluteFill, shine]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0.2" stopColor={colors.border} stopOpacity={0} />
                <Stop offset="0.5" stopColor={colors.border} stopOpacity={1} />
                <Stop offset="0.8" stopColor={colors.border} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#shine)" />
          </Svg>
        </Animated.View>
      )}
    </View>
  )
}
