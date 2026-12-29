import { useState, type ReactNode } from "react"
import { KeyboardAvoidingView, ScrollView, View, type ScrollViewProps } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { cn } from "@/lib/cn"

/**
 * Khung một màn: nền tối, chừa tai thỏ/thanh trạng thái, lề 20px như cột 430px của web.
 * Nội dung giãn hết chiều cao (flexGrow) để màn luồng đẩy nút hành động xuống đáy bằng `mt-auto`,
 * như FlowScreen của web. `background` vẽ sau nội dung (ảnh đầu màn). `scroll=false` cho màn tự
 * lo cuộn (danh sách dài, chat). `footer` ghim dưới đáy, ngoài vùng cuộn: như StickyAction web, màn dài cỡ
 * nào nút chính vẫn trong tầm tay.
 */
export function Screen({
  children,
  scroll = true,
  background,
  footer,
  className,
}: {
  children: ReactNode
  scroll?: boolean
  background?: ReactNode
  footer?: ReactNode
  className?: string
}) {
  const insets = useSafeAreaInsets()
  const padding = { paddingTop: insets.top + 16, paddingBottom: footer ? 16 : insets.bottom + 24 }
  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-bg">
      {background}
      {scroll ? (
        <ScreenScroll
          className="flex-1"
          contentContainerClassName={cn("px-5", className)}
          contentContainerStyle={[{ flexGrow: 1 }, padding]}
          keyboardShouldPersistTaps="handled"
          // Kéo màn là ẩn bàn phím số (màn buổi tập, mức tạ): iOS không có nút ẩn trên bàn phím số.
          keyboardDismissMode="on-drag"
        >
          {children}
        </ScreenScroll>
      ) : (
        <View className={cn("flex-1 px-5", className)} style={padding}>
          {children}
        </View>
      )}
      {footer && (
        <View className="border-t border-border bg-bg px-5 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
          {footer}
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

/**
 * ScrollView của một màn. App vẽ tràn lên cả thanh trạng thái: cuộn rồi thì phải có dải nền trên cùng, không thì chữ
 * đè lên đồng hồ, cột sóng của máy. Chưa cuộn thì để trống cho ảnh đầu màn chạy lên tận mép.
 */
export function ScreenScroll(props: ScrollViewProps) {
  const insets = useSafeAreaInsets()
  const [scrolled, setScrolled] = useState(false)
  return (
    <>
      <ScrollView {...props} scrollEventThrottle={16} onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > 0)} />
      {scrolled && (
        <View pointerEvents="none" className="absolute inset-x-0 top-0 bg-bg" style={{ height: insets.top }} />
      )}
    </>
  )
}
