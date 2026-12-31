import { useEffect, useState } from "react"
import { Image, Pressable, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { ChevronDown, CloudOff, X } from "lucide-react-native"
import type { Stretch } from "@/features/stretch/types"
import { clockAt, formatClock, isLastSecond } from "@/features/stretch/utils/stretch"
import { exerciseImageUrl } from "@/lib/exerciseImage"
import { Screen } from "~/components/Screen"
import { StatusBlock } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { useMarkStretchDone, useStretchDay } from "~/features/stretch/api/useStretches"
import { API_URL } from "~/lib/config"
import { useColors } from "~/lib/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }
const SIDE = { left: "Bên trái", right: "Bên phải" }

/**
 * Bản mobile của web/src/features/stretch/pages/StretchPage.tsx: một bài mỗi lần, đồng hồ đếm ngược do code chạy.
 * Bài đang làm nằm ở tham số `bai` như `?bai=` bên web.
 */
export default function StretchScreen() {
  const colors = useColors()
  const router = useRouter()
  const params = useLocalSearchParams<{ date: string; bai?: string }>()
  const day = useStretchDay(params.date)
  const markDone = useMarkStretchDone(params.date)

  if (day.isLoading) return <StretchSkeleton />
  if (day.isError || !day.data?.items.length) {
    return (
      <Screen>
        <StatusBlock icon={CloudOff} tone="danger" title="Không mở được bài giãn cơ">
          <Button variant="secondary" onPress={() => day.refetch()}>
            Thử lại
          </Button>
        </StatusBlock>
      </Screen>
    )
  }

  const items = day.data.items
  const index = Math.min(Math.max(Number(params.bai) || 0, 0), items.length - 1)

  // Hết giờ hay bấm Bài sau đều tính bài này xong. setParams đổi bài tại chỗ, nút lùi về thẳng Lịch.
  function finish() {
    markDone.mutate(items[index].slug)
    if (index + 1 < items.length) router.setParams({ bai: String(index + 1) })
    else router.dismissTo("/schedule")
  }

  return (
    <Screen>
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Về Lịch"
          onPress={() => router.dismissTo("/schedule")}
          className="size-10 items-center justify-center rounded-full bg-surface"
        >
          <X size={20} color={colors.text} />
        </Pressable>
        <Text className="text-sm font-bold text-text" style={NUM}>
          Bài {index + 1}/{items.length}
        </Text>
        <View className="size-10" />
      </View>
      {/* Như mockup: bài xong màu chữ, bài đang làm tô nửa vạch. Không dùng SegmentBar của buổi tập (xong là màu xanh). */}
      <View className="mt-3.5 flex-row gap-1">
        {items.map((s, i) => (
          <View key={s.slug} className={s.done && i !== index ? "h-1 flex-1 rounded-full bg-text" : "h-1 flex-1 overflow-hidden rounded-full bg-surface-2"}>
            {i === index && <View className="h-full w-1/2 bg-text" />}
          </View>
        ))}
      </View>
      {/* key: sang bài mới thì đồng hồ, tạm dừng, mục Cách làm về lại từ đầu. */}
      <Player key={index} stretch={items[index]} isLast={index === items.length - 1} onFinish={finish} />
    </Screen>
  )
}

function Player({ stretch, isLast, onFinish }: { stretch: Stretch; isLast: boolean; onFinish: () => void }) {
  const colors = useColors()
  const [elapsed, setElapsed] = useState(0)
  const [paused, setPaused] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [animatedBroken, setAnimatedBroken] = useState(false)
  const clock = clockAt(stretch, elapsed)

  // Mỗi giây hẹn một lần; giây cuối thì gọi xong bài ngay trong hẹn giờ, không qua state, nên chỉ gọi đúng một lần.
  useEffect(() => {
    if (paused) return
    const timer = setTimeout(() => {
      if (isLastSecond(stretch, elapsed)) onFinish()
      else setElapsed(elapsed + 1)
    }, 1000)
    return () => clearTimeout(timer)
  }, [paused, elapsed, stretch, onFinish])

  return (
    <>
      {/* Ảnh động vuông phóng hết khổ như mockup; không có ảnh động thì dùng ảnh tĩnh. iOS tự chạy GIF. */}
      <Image
        source={{
          uri: `${API_URL}${exerciseImageUrl(stretch.slug, animatedBroken ? "still" : "animated", stretch.imageVersion ?? undefined)}`,
        }}
        onError={() => setAnimatedBroken(true)}
        className="mt-[18px] aspect-square w-full rounded-lg bg-white"
        resizeMode="contain"
      />
      <Text className="mt-4 text-[24px] font-extrabold leading-[29px] tracking-[-0.5px] text-text">{stretch.name}</Text>
      {clock.side && <Text className="mt-1 text-[15px] font-semibold text-text-muted">{SIDE[clock.side]}</Text>}
      <Text className="mt-3.5 text-[64px] font-extrabold leading-[64px] tracking-[-2px] text-text" style={NUM}>
        {formatClock(clock.left)}
      </Text>
      <View className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
        <View
          className="h-full rounded-full bg-accent"
          style={{ width: `${((stretch.holdSeconds - clock.left) / stretch.holdSeconds) * 100}%` }}
        />
      </View>
      {stretch.steps.length > 0 && (
        <View className="mt-4">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: guideOpen }}
            onPress={() => setGuideOpen((o) => !o)}
            className="flex-row items-center gap-1 self-start py-1"
          >
            <Text className="text-sm font-bold text-text">Cách làm</Text>
            <View style={guideOpen ? { transform: [{ rotate: "180deg" }] } : undefined}>
              <ChevronDown size={16} color={colors.text} />
            </View>
          </Pressable>
          {guideOpen && (
            <View className="mt-2 gap-1">
              {stretch.steps.map((step, i) => (
                <Text key={step} className="text-sm leading-relaxed text-text-muted">
                  {i + 1}. {step}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}
      <View className="mt-auto flex-row gap-2.5 pt-[18px]">
        {/* Tạm dừng chỉ có viền trên nền trang, như mockup. */}
        <Button variant="secondary" className="flex-1 bg-bg" onPress={() => setPaused((p) => !p)}>
          {paused ? "Tiếp tục" : "Tạm dừng"}
        </Button>
        <Button className="flex-1" onPress={onFinish}>
          {isLast ? "Xong" : "Bài sau"}
        </Button>
      </View>
    </>
  )
}

function StretchSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải" className="flex-1">
        <View className="flex-row items-center justify-between">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-16" />
          <View className="size-10" />
        </View>
        <Skeleton className="mt-3.5 h-1" />
        <Skeleton className="mt-[18px] aspect-square rounded-lg" />
        <Skeleton className="mt-4 h-7 w-56" />
        <Skeleton className="mt-4 h-16 w-28" />
      </View>
    </Screen>
  )
}
