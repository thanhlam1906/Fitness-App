import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { CalendarOff, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CloudOff, List } from "lucide-react-native"
import type { ScheduledWorkoutView } from "@/features/schedule/types"
import {
  dayTitle,
  parseIso,
  programMonths,
  toIso,
  toMonth,
  toWeek,
  WEEKDAY_LABELS,
  weekProgress,
  type MonthCell,
} from "@/features/schedule/utils/weeks"
import { cn } from "@/lib/cn"
import { ApiError } from "~/api/client"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { StatusBlock } from "~/components/StatusViews"
import { DayCard } from "~/features/schedule/components/DayCard"
import { ProgramEndedCard } from "~/features/schedule/components/ProgramEndedCard"
import { ProgressSection } from "~/features/schedule/components/ProgressSection"
import { useNewDayOnResume, useRefreshOnFocus } from "~/lib/focus"
import { useSchedule } from "~/features/schedule/api/useSchedule"
import { useColors } from "~/lib/theme"

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const NUM = { fontVariant: ["tabular-nums" as const] }
// 7 ô một hàng: lưới grid-cols-7 của web.
const CELL = { width: `${100 / 7}%` as const }

/**
 * Màn Lịch (doc/design-ui-m3-v1.md; bố cục mới doc/mockup-giao-dien-moi, duyệt 12-28) — bản mobile của
 * SchedulePage web: dải tuần mở được thành lưới tháng, thẻ ngày bên dưới, khối Tiến bộ cuối màn. Ngày
 * đang chọn nằm ở tham số `ngay` của route như `?ngay=` bên web; tháng đang xem suy ra từ ngày đang chọn.
 */
export default function ScheduleScreen() {
  const colors = useColors()
  const router = useRouter()
  const schedule = useSchedule()
  const params = useLocalSearchParams<{ ngay?: string }>()
  const [monthOpen, setMonthOpen] = useState(false)
  useRefreshOnFocus(schedule.refetch)
  useNewDayOnResume(() => router.setParams({ ngay: undefined }))

  if (schedule.isLoading) return <MonthSkeleton />

  if (schedule.isError) {
    if (schedule.error instanceof ApiError && schedule.error.status === 404) {
      return <NoProgram title="Chưa có chương trình" />
    }
    return (
      <Screen>
        <StatusBlock icon={CloudOff} tone="danger" title="Không tải được lịch" detail={schedule.error.message}>
          <Button variant="secondary" onPress={() => schedule.refetch()}>
            Thử lại
          </Button>
        </StatusBlock>
      </Screen>
    )
  }

  const { workouts, restDays } = schedule.data!
  if (workouts.length === 0) return <NoProgram title="Lịch chưa có buổi nào" />

  const todayIso = toIso(new Date())
  const asked = params.ngay
  // Đúng khuôn chưa đủ: "2026-02-30" tràn sang tháng 3 và không có ô nào trong lưới.
  const selected = asked && ISO_DATE.test(asked) && toIso(parseIso(asked)) === asked ? asked : todayIso
  const shown = parseIso(selected)
  const year = shown.getFullYear()
  const month = shown.getMonth()
  const cells = monthOpen ? toMonth(year, month, workouts, restDays) : toWeek(selected, workouts, restDays)
  const cell = cells.find((c) => c.date === selected)!
  const progress = weekProgress(workouts, schedule.data!.startDate)
  // Buổi hôm nay chưa tập vẫn là PLANNED, nên tập xong hoặc qua ngày thì lịch mới hết.
  const ended = workouts.every((w) => w.status !== "PLANNED")

  // Chỉ lật trong các tháng có buổi của chương trình.
  const months = programMonths(workouts)
  const key = year * 12 + month
  const prev = months.filter((m) => m.year * 12 + m.month < key).at(-1)
  const next = months.find((m) => m.year * 12 + m.month > key)

  function select(iso: string) {
    router.setParams({ ngay: iso })
  }

  // Lật sang tháng có hôm nay thì chọn hôm nay, tháng khác thì chọn ngày 1.
  function goMonth(m: { year: number; month: number }) {
    const today = new Date()
    select(today.getFullYear() === m.year && today.getMonth() === m.month ? todayIso : toIso(new Date(m.year, m.month, 1)))
  }

  return (
    <Screen>
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text accessibilityRole="header" className="text-[22px] font-bold leading-[28px] tracking-[-0.55px] text-text" style={NUM}>
            {progress.weekIndex === null ? "Lịch" : `Tuần ${progress.weekIndex}`}
            <Text className="text-[15px] font-semibold text-text-muted">
              {progress.weekIndex === null ? ` ${progress.totalWeeks} tuần` : `/${progress.totalWeeks}`}
            </Text>
          </Text>
          {progress.total > 0 && <WeekBar done={progress.done} total={progress.total} />}
        </View>
        {/* Sửa cả chương trình ở màn riêng (doc/design-chuong-trinh-v1.md); sửa một ngày ở thẻ ngày. */}
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push("/my-program")}
          hitSlop={4}
          className="h-9 flex-row items-center gap-1.5 rounded-full bg-surface px-3.5 active:bg-surface-2"
        >
          <List size={14} color={colors.text} />
          <Text className="text-[13px] font-semibold text-text">Chương trình</Text>
        </Pressable>
      </View>

      {monthOpen && (
        <View className="mt-3.5 flex-row items-center justify-between">
          <MonthNav label="Tháng trước" disabled={!prev} onPress={() => prev && goMonth(prev)}>
            <ChevronLeft size={18} color={colors["text-muted"]} />
          </MonthNav>
          <Text className="text-base font-bold text-text" style={NUM}>
            Tháng {month + 1}, {year}
          </Text>
          <MonthNav label="Tháng sau" disabled={!next} onPress={() => next && goMonth(next)}>
            <ChevronRight size={18} color={colors["text-muted"]} />
          </MonthNav>
        </View>
      )}

      <View className="mt-4 flex-row">
        {WEEKDAY_LABELS.map((d) => (
          <Text key={d} style={CELL} className={cn("text-center text-[11px]", d === "CN" ? "text-danger" : "text-text-muted")}>
            {d}
          </Text>
        ))}
      </View>
      <View className="mt-1.5 flex-row flex-wrap">
        {cells.map((c) => (
          <DayButton key={c.date} cell={c} selected={c.date === selected} onSelect={() => select(c.date)} />
        ))}
      </View>
      <View className="mt-1.5 flex-row justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: monthOpen }}
          hitSlop={8}
          onPress={() => setMonthOpen(!monthOpen)}
          className="flex-row items-center gap-1"
        >
          <Text className="text-[13px] font-semibold text-text">{monthOpen ? "Thu gọn" : "Cả tháng"}</Text>
          {monthOpen ? <ChevronUp size={14} color={colors.text} /> : <ChevronDown size={14} color={colors.text} />}
        </Pressable>
      </View>

      {ended && <ProgramEndedCard workouts={workouts} />}
      {/* Hết lịch rồi thì thẻ của ngày trống chỉ nhắc lại điều thẻ trên vừa nói. */}
      {(!ended || cell.workout) && <DayCard cell={cell} workouts={workouts} />}
      <ProgressSection workouts={workouts} />
    </Screen>
  )
}

function NoProgram({ title }: { title: string }) {
  const router = useRouter()
  return (
    <Screen>
      <StatusBlock icon={CalendarOff} title={title}>
        <Button onPress={() => router.push("/program")}>Chọn chương trình</Button>
      </StatusBlock>
    </Screen>
  )
}

/** Buổi của tuần này thành từng vạch, vạch đậm là buổi đã tập: thay kiểu "Tuần 3 / 8 · 1/3 buổi". */
function WeekBar({ done, total }: { done: number; total: number }) {
  return (
    <View className="mt-1.5 flex-row items-center gap-2">
      <View className="flex-row gap-1">
        {Array.from({ length: total }, (_, i) => (
          <View key={i} className={cn("h-1 w-5 rounded-full", i < done ? "bg-accent" : "bg-surface-2")} />
        ))}
      </View>
      <Text className="text-xs text-text-muted" style={NUM}>
        {done}/{total} buổi tuần này
      </Text>
    </View>
  )
}

const STATUS_WORD: Record<ScheduledWorkoutView["status"], string> = {
  DONE: "đã tập",
  PLANNED: "sắp tới",
  MISSED: "bỏ lỡ",
  SKIPPED: "bỏ lỡ",
}

function DayButton({ cell, selected, onSelect }: { cell: MonthCell; selected: boolean; onSelect: () => void }) {
  const status = cell.workout?.status
  const todayToGo = cell.isToday && status === "PLANNED"
  const missed = status === "MISSED" || status === "SKIPPED"
  const label = [dayTitle(cell.date), cell.isToday && "hôm nay", status && STATUS_WORD[status]].filter(Boolean).join(", ")
  return (
    <View style={CELL} className="py-0.5">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        onPress={onSelect}
        className="h-[48px] items-center justify-center rounded-md"
      >
        {/* Viền 1.5px thay cho shadow inset của web (RN không có). key theo trạng thái: Android thêm nền hay viền vào
            ô tròn đã hiện thì mất góc bo, ô thành vuông (gặp 12-29 sau khi tạo chương trình); dựng lại thì tròn. */}
        <View
          key={`${status}-${todayToGo}`}
          className={cn(
            "size-[36px] items-center justify-center rounded-full",
            !cell.inMonth && "opacity-35",
            todayToGo && "bg-accent",
            !todayToGo && status === "DONE" && "bg-success-tint",
            !todayToGo && status === "PLANNED" && "border-[1.5px] border-accent",
            missed && "border-[1.5px] border-danger",
          )}
        >
          <Text
            className={cn(
              "text-[15px] text-text",
              todayToGo && "font-extrabold text-accent-fg",
              !todayToGo && status === "DONE" && "font-bold text-success",
              missed && "text-danger",
              cell.isToday && !status && "font-extrabold text-accent",
            )}
            style={NUM}
          >
            {Number(cell.date.slice(8))}
          </Text>
        </View>
        {/* Ngày đang chọn: vạch dưới số, không tô nền, để màu của ô vẫn nói trạng thái buổi. */}
        {selected && <View className="absolute bottom-0 h-[3px] w-[18px] rounded-sm bg-text" />}
      </Pressable>
    </View>
  )
}

function MonthNav({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string
  disabled: boolean
  onPress: () => void
  children: ReactNode
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      // Nút 32px trông gọn, vùng bấm nới ra 44px.
      hitSlop={6}
      className={cn("size-8 items-center justify-center rounded-full bg-surface", disabled && "opacity-30")}
    >
      {children}
    </Pressable>
  )
}

/** §5.3 — skeleton đúng hình đầu màn, dải tuần và khối hôm nay, không phải spinner giữa màn. */
function MonthSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải">
        <View className="flex-row items-center justify-between">
          <Skeleton className="h-7 w-36 rounded" />
          <Skeleton className="h-9 w-32 rounded-full" />
        </View>
        <View className="mt-8 flex-row">
          {Array.from({ length: 7 }, (_, i) => (
            <View key={i} style={CELL} className="items-center">
              <Skeleton className="size-9 rounded-full" />
            </View>
          ))}
        </View>
        <Skeleton className="-mx-5 mt-10 h-[380px] rounded-none" />
      </View>
    </Screen>
  )
}
