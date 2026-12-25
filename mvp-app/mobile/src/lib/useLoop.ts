import { useEffect, useState } from "react"
import { Animated, Easing } from "react-native"
import { useReducedMotion } from "react-native-reanimated"

/**
 * Giá trị chạy đều 0 → 1 rồi lặp lại tới khi màn đóng, cho khung chờ và ba chấm của trợ lý. Bật giảm chuyển động
 * thì đứng yên ở 0.
 *
 * Dùng Animated có sẵn của React Native, không dùng withRepeat của reanimated: reanimated 4.5 giữ sót mã của khung
 * đóng lúc đang chạy, mở màn nhiều nét vẽ sau đó thì app đứng vài giây (12-24, màn Kết buổi).
 */
export function useLoop(duration: number, delay = 0) {
  const [value] = useState(() => new Animated.Value(0))
  const reduced = useReducedMotion()

  useEffect(() => {
    if (reduced) return
    const loop = Animated.loop(
      Animated.timing(value, { toValue: 1, duration, delay, easing: Easing.linear, useNativeDriver: true }),
    )
    loop.start()
    return () => loop.stop()
  }, [value, duration, delay, reduced])

  return value
}
