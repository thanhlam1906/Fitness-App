import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useRouter, type Href } from "expo-router"
import { CalendarOff, ChevronRight, CloudOff, LayoutTemplate, Pencil, PencilRuler } from "lucide-react-native"
import { programDays, shortDayTitle, type ProgramDay } from "@/features/schedule/utils/programDays"
import { Target } from "~/features/schedule/components/Target"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import { parseIso, toIso, WEEKDAY_LABELS, weekProgress } from "@/features/schedule/utils/weeks"
import { cn } from "@/lib/cn"
import { ApiError } from "~/api/client"
import { BackLink } from "~/components/BackLink"
import { ExerciseImage } from "~/components/ExerciseImage"
import { SectionTitle as SectionLabel } from "~/components/SectionTitle"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { StatusBlock } from "~/components/StatusViews"
import { useCurrentProgram } from "~/features/program/api/useCurrentProgram"
import { ExerciseGuideSheet } from "~/features/schedule/components/ExerciseGuideSheet"
import { TrainingDaysSheet } from "~/features/schedule/components/TrainingDaysSheet"
import { useSchedule } from "~/features/schedule/api/useSchedule"
import { ProgramDayEditSheet } from "~/features/schedule/components/WorkoutEditor"
import { useColors } from "~/lib/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }

const OPTIONS: { Icon: typeof LayoutTemplate; title: string; to: Href }[] = [
  { Icon: LayoutTemplate, title: "Chọn chương trình khác", to: "/program" },
  { Icon: PencilRuler, title: "Tự thiết kế lịch", to: "/my-schedule" },
]

const dayMonth = (iso: string) => {
  const d = parseIso(iso)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

/**
 * "Chương trình của tôi" (doc/design-chuong-trinh-v1.md, mockup doc/mockup-program/demo.html) — bản
 * mobile của MyProgramPage web: cả chương trình một lượt theo loại buổi, sửa một loại buổi, đổi ngày tập.
 * Khác web: chỉ có tên và số, không có câu giải thích (người dùng chốt 12-25).
 */
export default function MyProgramScreen() {
  const colors = useColors()
  const router = useRouter()
  const schedule = useSchedule()
  const program = useCurrentProgram()
  const [editing, setEditing] = useState<ProgramDay | null>(null)
  const [daysOpen, setDaysOpen] = useState(false)
  const [guide, setGuide] = useState<ScheduledExerciseView | null>(null)

  if (schedule.isLoading || program.isLoading) {
    return <MyProgramSkeleton />
  }
  if ([schedule.error, program.error].some((e) => e instanceof ApiError && e.status === 404)) {
    return (
      <Screen>
        <StatusBlock icon={CalendarOff} title="Chưa có chương trình">
          <Button onPress={() => router.push("/program")}>Chọn chương trình</Button>
        </StatusBlock>
      </Screen>
    )
  }
  if (schedule.isError || program.isError) {
    return (
      <Screen>
        <StatusBlock icon={CloudOff} tone="danger" title="Không tải được chương trình">
          <Button
            variant="secondary"
            onPress={() => {
              schedule.refetch()
              program.refetch()
            }}
          >
            Thử lại
          </Button>
        </StatusBlock>
      </Screen>
    )
  }

  const { workouts, restDays, startDate } = schedule.data!
  const current = program.data!
  const isCustom = current.templateId === null
  const days = programDays(workouts, toIso(new Date()))
  const progress = weekProgress(workouts, startDate)
  const trainingDays = WEEKDAY_LABELS.map((_, i) => i + 1).filter((d) => !restDays.includes(d))
  const lastDate = workouts.at(-1)?.scheduledOn

  return (
    <Screen>
      <BackLink label="Lịch" fallback="/schedule" />
      <Text className="mt-3 text-[28px] font-extrabold leading-[34px] tracking-[-0.5px] text-text">{current.templateName}</Text>
      <View className="mt-2 flex-row flex-wrap items-center gap-2">
        {progress.weekIndex !== null && (
          <View className="rounded-full bg-surface-2 px-2 py-0.5">
            <Text className="text-[11px] font-bold text-text" style={NUM}>
              Tuần {progress.weekIndex}/{progress.totalWeeks}
            </Text>
          </View>
        )}
        <Text className="text-[13px] text-text-muted" style={NUM}>
          Từ <Text className="font-semibold text-text">{dayMonth(startDate)}</Text>
          {lastDate && (
            <>
              {" "}đến <Text className="font-semibold text-text">{dayMonth(lastDate)}</Text>
            </>
          )}
        </Text>
      </View>

      <SectionTitle
        action={
          !isCustom && (
            <Pressable accessibilityRole="button" onPress={() => setDaysOpen(true)} hitSlop={12}>
              <Text className="px-1 text-[13px] font-bold text-accent">Sửa</Text>
            </Pressable>
          )
        }
      >
        Ngày tập trong tuần
      </SectionTitle>
      <View className="flex-row gap-1.5">
        {WEEKDAY_LABELS.map((w, i) => {
          const on = trainingDays.includes(i + 1)
          return (
            <View
              key={w}
              accessibilityLabel={`${w}: ${on ? "ngày tập" : "nghỉ"}`}
              className={cn("h-9 flex-1 items-center justify-center rounded-md", on ? "bg-accent-tint" : "bg-surface opacity-60")}
            >
              <Text className={cn("text-[13px] font-bold", on ? "text-accent" : "text-text-muted")}>{w}</Text>
            </View>
          )
        })}
      </View>

      <SectionTitle>Các buổi</SectionTitle>
      {days.map((day) => (
        <ProgramDayCard key={day.label} day={day} onEdit={() => setEditing(day)} onGuide={setGuide} />
      ))}

      <SectionTitle>Đổi cả chương trình</SectionTitle>
      {OPTIONS.map(({ Icon, title, to }) => (
        <Pressable
          key={title}
          accessibilityRole="link"
          onPress={() => router.push(to)}
          className="mt-2.5 flex-row items-center gap-3 rounded-lg border border-border bg-surface p-3.5"
        >
          <View className="size-[42px] items-center justify-center rounded-md bg-accent-tint">
            <Icon size={22} color={colors.accent} />
          </View>
          <Text className="flex-1 text-[15px] font-bold text-text">{title}</Text>
          <ChevronRight size={18} color={colors["text-muted"]} />
        </Pressable>
      ))}

      {editing?.next && (
        <ProgramDayEditSheet
          label={editing.label}
          remaining={editing.remaining}
          workout={editing.next}
          open
          onClose={() => setEditing(null)}
        />
      )}
      {!isCustom && (
        <TrainingDaysSheet
          open={daysOpen}
          onClose={() => setDaysOpen(false)}
          workouts={workouts}
          startDate={startDate}
          trainingDays={trainingDays}
          sessionsMin={current.sessionsMin}
          sessionsMax={current.sessionsMax}
        />
      )}
      {guide && <ExerciseGuideSheet exercise={guide} days={days} open onClose={() => setGuide(null)} />}
    </Screen>
  )
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View className="mb-2.5 mt-6 flex-row items-center justify-between">
      <SectionLabel>{children}</SectionLabel>
      {action}
    </View>
  )
}

function ProgramDayCard({
  day,
  onEdit,
  onGuide,
}: {
  day: ProgramDay
  onEdit: () => void
  onGuide: (exercise: ScheduledExerciseView) => void
}) {
  const colors = useColors()
  return (
    <View className="mt-2.5 rounded-lg border border-border bg-surface p-3.5">
      <View className="flex-row items-start justify-between gap-2.5">
        <View className="flex-1">
          <Text className="text-lg font-extrabold text-text">Buổi {day.label}</Text>
          <Text className="mt-0.5 text-xs text-text-muted" style={NUM}>
            {day.next ? `Còn ${day.remaining} buổi, tiếp theo ${shortDayTitle(day.next.scheduledOn)}` : "Đã tập hết"}
          </Text>
        </View>
        {day.next && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Sửa buổi ${day.label}`}
            onPress={onEdit}
            className="h-8 flex-row items-center gap-1.5 rounded-sm border border-border bg-surface-2 px-3"
          >
            <Pencil size={14} color={colors.text} />
            <Text className="text-[13px] font-bold text-text">Sửa</Text>
          </Pressable>
        )}
      </View>
      <View className="mt-2.5">
        {day.exercises.map((ex) => (
          <Pressable
            key={ex.id}
            accessibilityRole="button"
            onPress={() => onGuide(ex)}
            className="flex-row items-center gap-2.5 border-t border-border py-2.5"
          >
            <ExerciseImage slug={ex.exerciseSlug} version={ex.imageVersion} alt="" variant="thumb" />
            <Text className="flex-1 text-sm text-text">{ex.exerciseName}</Text>
            <Target ex={ex} textClass="text-[13px]" />
            <ChevronRight size={16} color={colors["text-muted"]} />
          </Pressable>
        ))}
      </View>
    </View>
  )
}

/** Cùng khung với màn: nút Lịch, tiêu đề chương trình, 7 ô ngày, các thẻ buổi, hai lối đổi chương trình. */
function MyProgramSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải">
        <Skeleton className="h-5 w-12" />
        <Skeleton className="mt-3 h-8 w-64" />
        <Skeleton className="mt-2 h-4 w-48" />
        <Skeleton className="mb-2.5 mt-6 h-3 w-40" />
        <View className="flex-row gap-1.5">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-9 flex-1" />
          ))}
        </View>
        <Skeleton className="mb-2.5 mt-6 h-3 w-48" />
        <Skeleton className="mt-2.5 h-44 rounded-[14px]" />
        <Skeleton className="mt-2.5 h-44 rounded-[14px]" />
        <Skeleton className="mb-2.5 mt-6 h-3 w-40" />
        <Skeleton className="mt-2.5 h-[72px] rounded-[14px]" />
        <Skeleton className="mt-2.5 h-[72px] rounded-[14px]" />
      </View>
    </Screen>
  )
}
