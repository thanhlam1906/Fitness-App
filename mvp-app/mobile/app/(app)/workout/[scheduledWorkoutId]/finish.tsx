import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { CloudOff, SearchX } from "lucide-react-native"
import type { SetLogResponse } from "@/features/workout/types"
import { cn } from "@/lib/cn"
import { formatDayMonth, formatNumber } from "@/lib/format"
import { BodyMap } from "~/features/workout/components/BodyMap"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { IconText, StatusBlock } from "~/components/StatusViews"
import { useSchedule } from "~/features/schedule/api/useSchedule"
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

  const workout = schedule.data?.workouts.find((w) => w.id === scheduledWorkoutId)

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

  return (
    <Screen>
      <Text className="text-[13px] text-text-muted" style={NUM}>
        {formatDayMonth(workout.scheduledOn)}
      </Text>
      <Text className="mt-1 text-[28px] font-extrabold leading-[35px] tracking-[-0.5px] text-text">Xong buổi {workout.label ?? ""}.</Text>

      <View className="mt-[18px] flex-row flex-wrap gap-2">
        <Stat value={`${stats.loggedSets}`} label="set đã ghi" />
        <Stat value={formatNumber(stats.volumeKg)} label="kg tổng tạ" />
        <Stat value={`${stats.doneExercises} / ${workout.exercises.length}`} label="bài hoàn thành" />
        <Stat value={elapsed(session.data!.startedAt)} label="thời gian" />
      </View>

      <View className="mt-6">
        <Text className="text-[17px] font-bold text-text">
          Buổi này nặng cỡ nào? <Text className="font-normal text-text-muted">(tuỳ chọn)</Text>
        </Text>
        <Text className="mt-1 text-xs text-text-muted">4 là nhẹ nhàng, 10 là không thêm được rep nào.</Text>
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
        {sessionRpe != null && (
          <Text className="mt-2.5 text-xs text-text-muted">RPE trung bình các set đã ghi: {stats.avgRpe ?? "—"}</Text>
        )}
      </View>

      <View className="mt-6">
        <Text className="text-[17px] font-bold text-text">Có đau ở đâu không?</Text>
        <Text className="mt-1 text-xs leading-5 text-text-muted">
          Không đau thì bỏ qua. Báo đau sẽ giảm tạ, không phải chẩn đoán y tế.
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
    // Hai ô một hàng như lưới 2 cột của web.
    <View className="grow basis-[45%] rounded-md bg-surface p-3.5">
      <Text className="text-[26px] font-bold leading-[28px] text-text" style={NUM}>
        {value}
      </Text>
      <Text className="mt-1 text-xs text-text-muted">{label}</Text>
    </View>
  )
}

function summarise(sets: SetLogResponse[], exercises: { exerciseId: string; targetSets: number }[]) {
  const logged = sets.filter((s) => !s.skipped)
  const rpes = sets.map((s) => s.rpe).filter((r): r is number => r != null)
  return {
    loggedSets: logged.length,
    volumeKg: Math.round(logged.reduce((sum, s) => sum + (s.reps ?? 0) * (s.loadKg ?? 0), 0)),
    doneExercises: exercises.filter((ex) => sets.filter((s) => s.exerciseId === ex.exerciseId).length >= ex.targetSets)
      .length,
    avgRpe: rpes.length === 0 ? null : Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10,
  }
}

/** Cùng khung với màn kết buổi: ngày, tiêu đề, lưới 4 số, hai khối hỏi RPE và đau, nút cuối. */
function FinishSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải" className="flex-1">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="mt-1 h-8 w-56" />
        <View className="mt-4 gap-2">
          <View className="flex-row gap-2">
            <Skeleton className="h-20 flex-1" />
            <Skeleton className="h-20 flex-1" />
          </View>
          <View className="flex-row gap-2">
            <Skeleton className="h-20 flex-1" />
            <Skeleton className="h-20 flex-1" />
          </View>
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
