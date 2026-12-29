import { useEffect, useRef, useState } from "react"
import { Animated, Pressable, Text, View } from "react-native"
import { useReducedMotion } from "react-native-reanimated"
import { useLocalSearchParams, useRouter } from "expo-router"
import { CloudOff, SearchX } from "lucide-react-native"
import type { SetLogResponse } from "@/features/workout/types"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { primaryLabels, sessionLevels } from "@/lib/muscleMap"
import { byDate, dayTitle } from "@/features/schedule/utils/weeks"
import { finishHighlight } from "@/features/workout/utils/finishHighlight"
import { HeroBlock, HeroTag } from "~/components/Hero"
import { MuscleMap } from "~/components/MuscleMap"
import { BodyMap } from "~/features/workout/components/BodyMap"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { IconText, StatusBlock } from "~/components/StatusViews"
import { useSchedule, useSessionOfDay } from "~/features/schedule/api/useSchedule"
import { useFinishSession, useWorkoutSession } from "~/features/workout/api/useWorkoutSession"

const NUM = { fontVariant: ["tabular-nums" as const] }
const RPE_CHOICES = [4, 5, 6, 7, 8, 9, 10]

const SEVERITIES = [
  { value: 1, label: "1 nhẹ" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5 nặng" },
]
const SEVERE = 5

/**
 * Màn 6 concept-frontend-v1.md — kết buổi: tóm tắt, rồi báo đau (vùng + mức độ). Bản mobile của
 * FinishSessionPage web. Báo đau là tín hiệu ưu tiên CAO NHẤT của engine điều chỉnh. RPE hỏi mềm:
 * không chọn vẫn kết buổi được, backend lưu NULL chứ không phải 0.
 */
export default function FinishSessionScreen() {
  const router = useRouter()
  const { scheduledWorkoutId } = useLocalSearchParams<{ scheduledWorkoutId: string }>()
  const schedule = useSchedule()
  const session = useWorkoutSession(scheduledWorkoutId)
  const finish = useFinishSession(session.data?.id)

  const [bodyAreas, setBodyAreas] = useState<string[]>([])
  const [severity, setSeverity] = useState(2)
  const [sessionRpe, setSessionRpe] = useState<number | null>(null)

  const workouts = schedule.data?.workouts ?? []
  const workout = workouts.find((w) => w.id === scheduledWorkoutId)
  const done = workouts.filter((w) => w.status === "DONE" && w.id !== scheduledWorkoutId)
  // Lần gần nhất tập buổi cùng tên, để so tổng tạ.
  const previous = workout
    ? done.filter((w) => w.label === workout.label && w.scheduledOn <= workout.scheduledOn).sort(byDate).at(-1)
    : undefined
  const previousSession = useSessionOfDay(previous?.id ?? null)

  if (schedule.isLoading || session.isLoading) {
    return <FinishSkeleton />
  }
  if (session.isError || !workout) {
    return (
      <Screen>
        <StatusBlock
          icon={session.isError ? CloudOff : SearchX}
          tone="danger"
          title={session.isError ? "Không tải được buổi tập" : "Không tìm thấy buổi tập"}
          detail={session.isError ? session.error.message : undefined}
        >
          <Button variant="secondary" onPress={() => router.dismissTo("/schedule")}>
            Về lịch
          </Button>
        </StatusBlock>
      </Screen>
    )
  }

  const sets = session.data!.sets
  const stats = summarise(sets, workout.exercises)
  const previousKg =
    previous && previousSession.data ? summarise(previousSession.data.sets, previous.exercises).volumeKg : null
  const highlight = finishHighlight(sets, workout.exercises, stats.volumeKg, workout.label, previousKg)

  return (
    <Screen>
      {/* Khối đầu nền đậm tràn mép (doc/mockup-giao-dien-moi, duyệt 12-28): nhóm cơ vừa tập và một số nổi bật.
          Khác web: bắt đầu dưới thanh trạng thái, kẻo biểu tượng giờ, pin màu tối chìm vào nền đậm. */}
      <HeroBlock glow={false} className="-mt-4 pb-5.5 pt-6">
        <View className="flex-row items-center gap-2.5">
          <HeroTag>Buổi thứ {done.length + 1}</HeroTag>
          <Text className="text-[13px] text-hero-muted" style={NUM}>
            {dayTitle(workout.scheduledOn)}
          </Text>
        </View>
        <Text accessibilityRole="header" className="mt-2.5 text-[30px] font-bold leading-[35px] tracking-[-0.75px] text-hero-fg">
          Xong buổi {workout.label ?? ""}
        </Text>
        <View className="mt-4">
          <MuscleMap
            levels={sessionLevels(workout.exercises)}
            palette="session"
            labels={primaryLabels(workout.exercises)}
            height={160}
          />
        </View>
        {highlight && (
          <View className="mt-4">
            <Text className="text-sm font-semibold text-hero-muted">{highlight.title}</Text>
            <View className="flex-row items-end gap-2">
              <CountUp to={highlight.kg} />
              <Text className="pb-2 text-lg font-bold text-hero-fg">kg</Text>
            </View>
            {highlight.up && <UpPill text={highlight.up} />}
          </View>
        )}
      </HeroBlock>

      <View className="mt-3.5 flex-row gap-1.5">
        <Stat value={`${stats.loggedSets}`} label="set đã ghi" />
        {!highlight?.isVolume && <Stat value={formatNumber(stats.volumeKg)} label="kg tổng tạ" />}
        <Stat value={`${stats.doneExercises}/${workout.exercises.length}`} label="bài xong" />
        <Stat value={elapsed(session.data!.startedAt)} label="thời gian" />
      </View>

      <View className="mt-6">
        <Text className="text-[17px] font-bold text-text">
          Buổi này nặng cỡ nào? <Text className="font-normal text-text-muted">(tuỳ chọn)</Text>
        </Text>
        <View className="mt-3 flex-row gap-1.5">
          {RPE_CHOICES.map((value) => {
            const on = sessionRpe === value
            return (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setSessionRpe(on ? null : value)}
                className={cn("flex-1 items-center rounded-lg py-3", on ? "bg-accent" : "bg-surface")}
              >
                <Text className={on ? "text-[15px] font-bold text-accent-fg" : "text-sm text-text-muted"} style={NUM}>
                  {value}
                </Text>
              </Pressable>
            )
          })}
        </View>
        {/* Khác web: nghĩa ghi ngay ở hai đầu thang, không có câu giải thích (người dùng chốt 12-25). */}
        <View className="mt-1.5 flex-row justify-between">
          <Text className="text-xs text-text-muted">Nhẹ</Text>
          <Text className="text-xs text-text-muted">Hết sức</Text>
        </View>
      </View>

      <View className="mt-6">
        <Text className="text-[17px] font-bold text-text">
          Có đau ở đâu không? <Text className="font-normal text-text-muted">(tuỳ chọn)</Text>
        </Text>
        <View className="mt-3">
          <BodyMap
            value={bodyAreas}
            onChange={(area) =>
              setBodyAreas(bodyAreas.includes(area) ? bodyAreas.filter((a) => a !== area) : [...bodyAreas, area])
            }
          />
        </View>

        {bodyAreas.length > 0 && (
          <View className="mt-3.5 flex-row items-center gap-2.5">
            <Text className="text-[13px] text-text-muted">Mức độ</Text>
            <View className="flex-1 flex-row gap-1.5">
              {SEVERITIES.map((s) => {
                const on = severity === s.value
                return (
                  <Pressable
                    key={s.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => setSeverity(s.value)}
                    className={cn("flex-1 items-center rounded-lg py-2.5", on ? "border border-danger bg-danger-tint" : "bg-surface")}
                  >
                    <Text className={cn("text-[13px]", on ? "font-semibold text-danger" : "text-text-muted")} style={NUM}>
                      {s.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
        )}
        {/* Câu cố định, không chặn: người tập tự quyết có tập tiếp hay không (người dùng chốt 11-18). */}
        {bodyAreas.length > 0 && severity === SEVERE && (
          <Text accessibilityLiveRegion="polite" className="mt-2.5 text-xs text-danger">
            Đau nhói hoặc kéo dài vài ngày thì nên nghỉ và hỏi bác sĩ.
          </Text>
        )}
      </View>

      {finish.isError && <IconText className="mt-3">{finish.error.message}</IconText>}

      {/* mt-auto về 0 khi nội dung cao hơn màn: khoảng cách tối thiểu phải nằm ở phần tử riêng. */}
      <View className="mt-auto h-6" />
      <Button
        className="w-full"
        disabled={finish.isPending}
        onPress={() =>
          finish.mutate(
            { painReports: bodyAreas.map((bodyArea) => ({ bodyArea, severity, note: "" })), sessionRpe },
            { onSuccess: () => router.dismissTo("/schedule") },
          )
        }
      >
        {finish.isPending ? "Đang lưu…" : "Lưu và về lịch"}
      </Button>
    </Screen>
  )
}

/** Buổi chưa kết thúc nên finishedAt còn null — đếm từ lúc bắt đầu tới bây giờ. */
function elapsed(startedAt: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(startedAt).getTime()) / 60000))
  return minutes < 60 ? `${minutes}′` : `${Math.floor(minutes / 60)}h${minutes % 60}`
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View className="flex-1 rounded-md bg-surface p-2.5">
      <Text className="text-lg font-bold leading-[20px] tracking-[-0.4px] text-text" style={NUM}>
        {value}
      </Text>
      <Text className="mt-1 text-[11px] text-text-muted">{label}</Text>
    </View>
  )
}

/** Số nổi bật đếm từ 0 lên trong 0,9 giây lúc mở màn. Máy bật giảm chuyển động thì hiện số luôn. */
function CountUp({ to }: { to: number }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(reduced ? to : 0)
  useEffect(() => {
    if (reduced) {
      setShown(to)
      return
    }
    const start = Date.now()
    let frame = requestAnimationFrame(function tick() {
      const k = Math.min(1, (Date.now() - start) / 900)
      setShown(k === 1 ? to : to * (1 - (1 - k) ** 3))
      if (k < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [to, reduced])
  const decimals = Number.isInteger(to) ? 0 : 1
  return (
    <Text
      accessibilityLabel={formatNumber(to, 2)}
      className="text-[60px] font-bold leading-[62px] tracking-[-2.4px] text-hero-num"
      style={NUM}
    >
      {formatNumber(shown === to ? to : +shown.toFixed(decimals), 2)}
    </Text>
  )
}

/** Nhãn tăng hiện sau khi số đếm xong, như .pop-in web: trồi lên và phóng nhẹ trong 0,5 giây. */
function UpPill({ text }: { text: string }) {
  const reduced = useReducedMotion()
  const k = useRef(new Animated.Value(reduced ? 1 : 0)).current
  useEffect(() => {
    if (reduced) return
    const anim = Animated.spring(k, { toValue: 1, delay: 900, friction: 6, tension: 80, useNativeDriver: true })
    anim.start()
    return () => anim.stop()
  }, [k, reduced])
  return (
    <Animated.View
      accessibilityLabel={`Tăng ${text}`}
      style={{
        alignSelf: "flex-start",
        marginTop: 8,
        opacity: k,
        transform: [
          { translateY: k.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
          { scale: k.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
        ],
      }}
    >
      {/* Class đặt ở View thường: NativeWind không gắn class cho Animated.View. */}
      <View className="flex-row items-center gap-1.5 rounded-full bg-hero-btn-bg px-3 py-1.5">
        <Text className="text-sm font-bold text-hero-up">▲</Text>
        <Text className="text-sm font-bold text-hero-btn-fg" style={NUM}>
          {text}
        </Text>
      </View>
    </Animated.View>
  )
}

function summarise(sets: SetLogResponse[], exercises: { exerciseId: string; targetSets: number }[]) {
  const logged = sets.filter((s) => !s.skipped)
  return {
    loggedSets: logged.length,
    // Không làm tròn: 5 × 42,5 phải hiện 212,5 như trang Tiến bộ, không phải 213.
    volumeKg: logged.reduce((sum, s) => sum + (s.reps ?? 0) * (s.loadKg ?? 0), 0),
    doneExercises: exercises.filter((ex) => sets.filter((s) => s.exerciseId === ex.exerciseId).length >= ex.targetSets)
      .length,
  }
}

/** Cùng khung với màn kết buổi: khối đầu, hàng 4 số, hai khối hỏi RPE và đau, nút cuối. */
function FinishSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải" className="flex-1">
        <Skeleton className="-mx-5 -mt-4 h-[420px] rounded-none" />
        <View className="mt-3.5 flex-row gap-1.5">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-16 flex-1" />
          ))}
        </View>
        <Skeleton className="mt-6 h-5 w-44" />
        <Skeleton className="mt-3 h-11" />
        <Skeleton className="mt-6 h-5 w-40" />
        <Skeleton className="mt-3 h-56" />
        <View className="mt-auto h-6" />
        <Skeleton className="h-12" />
      </View>
    </Screen>
  )
}
