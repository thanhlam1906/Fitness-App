import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { BedDouble, CalendarMinus, Minus, Pencil } from "lucide-react-native"
import { summarizeSession } from "@/features/schedule/utils/sessionSummary"
import type { ScheduledExerciseView, ScheduledWorkoutView } from "@/features/schedule/types"
import { formatTarget } from "@/features/schedule/utils/programDays"
import { dayTitle, doneInLastDays, nextPlannedAfter, parseIso, type MonthCell } from "@/features/schedule/utils/weeks"
import { skipText } from "@/features/workout/utils/exerciseLogger"
import { Target } from "./Target"
import { cn } from "@/lib/cn"
import { formatKg, formatNumber } from "@/lib/format"
import { heatLevels, primaryLabels, sessionLevels, setsPerPart, topLabels } from "@/lib/muscleMap"
import { ExerciseImage } from "~/components/ExerciseImage"
import { HeroBlock, HeroButton, HeroTag } from "~/components/Hero"
import { MuscleMap } from "~/components/MuscleMap"
import { decisionReason, LoadDeltaBadge } from "~/components/LoadDeltaBadge"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { IconCircle, IconText } from "~/components/StatusViews"
import { WrongFeedbackButton } from "~/features/feedback/components/WrongFeedbackButton"
import { useSessionOfDay, useSessionsOfDays } from "~/features/schedule/api/useSchedule"
import { WorkoutEditSheet } from "~/features/schedule/components/WorkoutEditor"
import { StretchBlock } from "~/features/stretch/components/StretchBlock"
import { useColors } from "~/lib/theme"

const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]
const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Thẻ dưới lưới tháng: nội dung đổi theo trạng thái ngày đang chọn (doc/design-ui-m3-v1.md §2) —
 * bản mobile của DayCard web. Mở app ra là thẻ hôm nay, nên việc chính vẫn chỉ một chạm là
 * "Bắt đầu buổi tập".
 */
export function DayCard({
  cell,
  workouts,
}: {
  cell: MonthCell
  workouts: ScheduledWorkoutView[]
}) {
  const router = useRouter()
  const workout = cell.workout
  if (!workout) return <NoWorkoutCard cell={cell} workouts={workouts} />

  const status = workout.status
  if (status === "DONE") return <DoneCard cell={cell} workout={workout} />
  if (status === "MISSED" || status === "SKIPPED") {
    return (
      <CardShell cell={cell} workout={workout} pill={<Pill tone="danger">Bỏ lỡ</Pill>}>
        <PlanList workout={workout} />
        {/* Buổi bỏ lỡ vẫn tập được (backend không chặn) — người ta hay tập bù hôm sau. */}
        <Button variant="secondary" className="mt-3.5 w-full" onPress={() => router.push(`/workout/${workout.id}`)}>
          Tập bù buổi này
        </Button>
      </CardShell>
    )
  }
  if (cell.isToday) return <TodayCard cell={cell} workout={workout} />
  return (
    <CardShell cell={cell} workout={workout} pill={<Pill tone="muted">Sắp tới</Pill>}>
      <PlanList workout={workout} />
      <Decisions workout={workout} />
      <EditLink workout={workout} />
    </CardShell>
  )
}

/**
 * Hôm nay có buổi: khối nền đậm tô nhóm cơ của buổi, nút bắt đầu, rồi danh sách bài có ảnh
 * (doc/mockup-giao-dien-moi, duyệt 12-28). Mở app là thấy ngay hôm nay tập phần nào.
 */
function TodayCard({ cell, workout }: { cell: MonthCell; workout: ScheduledWorkoutView }) {
  const router = useRouter()
  const session = useSessionOfDay(workout.id)
  // Lịch đã nói sẵn buổi này có đang dở không: khỏi hiện "Bắt đầu" rồi mới đổi thành "Tiếp tục" khi buổi tải xong.
  const inProgress = session.data ? session.data.status === "IN_PROGRESS" : workout.inProgress
  const sets = workout.exercises.reduce((n, ex) => n + ex.targetSets, 0)
  return (
    <>
      <Hero cell={cell} title={`Buổi ${workout.label ?? ""}`}>
        <View className="mt-4">
          <MuscleMap
            levels={sessionLevels(workout.exercises)}
            palette="session"
            labels={primaryLabels(workout.exercises)}
            height={180}
          />
        </View>
        <HeroButton onPress={() => router.push(`/workout/${workout.id}`)}>
          {inProgress ? "Tiếp tục buổi tập" : "Bắt đầu buổi tập"}
        </HeroButton>
      </Hero>
      <View className="mb-1 mt-7 flex-row items-baseline justify-between">
        <Text accessibilityRole="header" className="text-[17px] font-bold text-text">
          Bài hôm nay
        </Text>
        <View className="flex-row gap-3">
          <Text className="text-[13px] text-text-muted" style={NUM}>
            <Text className="font-bold text-text">{workout.exercises.length}</Text> bài
          </Text>
          <Text className="text-[13px] text-text-muted" style={NUM}>
            <Text className="font-bold text-text">{sets}</Text> set
          </Text>
        </View>
      </View>
      {workout.exercises.map((ex, i) => (
        <ExerciseRow key={ex.id} exercise={ex} first={i === 0} />
      ))}
      {/* Đang tập dở thì không sửa buổi: set đã log đang bám vào danh sách bài hiện tại. */}
      {!inProgress && <EditLink workout={workout} />}
    </>
  )
}

/**
 * Hôm nay nghỉ: hình tô đậm dần theo số set mỗi nhóm cơ trong 7 ngày qua, để thấy tuần này đã tập phần
 * nào. Đếm set đã log của các buổi đã tập, không ước lượng.
 */
function RestHero({
  cell,
  next,
  workouts,
}: {
  cell: MonthCell
  next: ScheduledWorkoutView | null
  workouts: ScheduledWorkoutView[]
}) {
  // Lấy theo lịch rộng hơn rồi lọc theo giờ tập thật: buổi lỡ tuần trước mà hôm qua mới tập bù vẫn được tính,
  // và khớp với "7 ngày qua" của mục Tiến bộ (máy chủ tính theo giờ thật).
  // ponytail: buổi tập bù trễ hơn một tuần so với lịch thì không tính; nới số ngày nếu người tập hay bù muộn.
  const recent = doneInLastDays(workouts, 14)
  const sessions = useSessionsOfDays(recent.map((w) => w.id))
  const loading = sessions.some((s) => s.isLoading)
  // Một buổi tải lỗi thì không vẽ: thiếu buổi đó là số set sai mà không ai biết.
  const failed = sessions.some((s) => s.isError)
  // Từ 0 giờ của 6 ngày trước: 7 ngày tính cả hôm nay. Lấy từ ngày của thẻ chứ không gọi Date.now() lúc vẽ.
  const since = parseIso(cell.date).getTime() - 6 * 86_400_000
  const done = recent.flatMap((w, i) => {
    const session = sessions[i]?.data
    if (!session || Date.parse(session.startedAt) < since) return []
    const logged = session.sets.filter((s) => !s.skipped)
    // Theo bài chứ không theo dòng lịch: bài lặp hai lần trong buổi không bị đếm set hai lần.
    const groups = new Map(w.exercises.map((ex) => [ex.exerciseId, ex.muscleGroups]))
    return [...groups].map(([id, muscleGroups]) => ({
      muscleGroups,
      sets: logged.filter((s) => s.exerciseId === id).length,
    }))
  })
  const sets = setsPerPart(done.filter((d) => d.sets > 0))
  return (
    <Hero cell={cell} title={cell.isRestDay ? "Ngày nghỉ" : "Không có buổi"}>
      {loading ? (
        <View accessible accessibilityLabel="Đang tải" className="mt-4">
          <Skeleton className="h-[180px] opacity-20" />
        </View>
      ) : (
        !failed &&
        Object.keys(sets).length > 0 && (
          <>
            <Text className="mt-2.5 text-xs text-hero-muted">Set 7 ngày qua</Text>
            <View className="mt-4">
              <MuscleMap levels={heatLevels(sets)} palette="heat" labels={topLabels(sets)} height={180} />
            </View>
          </>
        )
      )}
      {next && (
        <Text className="mt-3.5 text-sm text-hero-fg" style={NUM}>
          Buổi tới:{" "}
          <Text className="font-bold">
            Buổi {next.label ?? ""}, {dayTitle(next.scheduledOn).toLowerCase()}
          </Text>
        </Text>
      )}
    </Hero>
  )
}

function ExerciseRow({ exercise: ex, first }: { exercise: ScheduledExerciseView; first: boolean }) {
  return (
    <View className={cn("flex-row gap-3 py-3", !first && "border-t border-border")}>
      <ExerciseImage slug={ex.exerciseSlug} version={ex.imageVersion} alt="" variant="thumb" />
      <View className="flex-1">
        <View className="flex-row items-baseline justify-between gap-3">
          <Text className="flex-1 text-[15px] font-semibold text-text">{ex.exerciseName}</Text>
          {ex.targetLoadKg !== null && (
            <Text className="text-[15px] font-bold text-text" style={NUM}>
              {formatKg(ex.targetLoadKg)}
            </Text>
          )}
        </View>
        <Text className="mt-0.5 text-[13px] text-text-muted" style={NUM}>
          {formatTarget(ex)}
        </Text>
        {ex.loadDecision && (
          <View className="mt-1.5">
            <View className="flex-row gap-2">
              <LoadDeltaBadge decision={ex.loadDecision} />
              <Text className="flex-1 text-xs leading-4 text-text-muted">{decisionReason(ex.loadDecision)}</Text>
            </View>
            <View className="mt-1">
              <WrongFeedbackButton source={{ loadDecisionId: ex.loadDecision.id }} />
            </View>
          </View>
        )}
      </View>
    </View>
  )
}

function Hero({ cell, title, children }: { cell: MonthCell; title: string; children: ReactNode }) {
  return (
    <HeroBlock accessibilityLabel={`Hôm nay, ${dayTitle(cell.date)}`} className="mt-5.5 pb-5 pt-5.5">
      <View className="flex-row items-center gap-2.5">
        <HeroTag>Hôm nay</HeroTag>
        <Text className="text-[13px] font-semibold text-hero-fg" style={NUM}>
          {dayTitle(cell.date)}
        </Text>
      </View>
      <Text className="mt-1.5 text-[36px] font-bold leading-[41px] tracking-[-0.9px] text-hero-fg">{title}</Text>
      {children}
    </HeroBlock>
  )
}

function DoneCard({ cell, workout }: { cell: MonthCell; workout: ScheduledWorkoutView }) {
  const session = useSessionOfDay(workout.id)
  let body: ReactNode
  if (session.isLoading) {
    // Khung của thẻ đã tập: lưới 3 số rồi các dòng bài.
    body = (
      <View accessible accessibilityLabel="Đang tải">
        <View className="mt-3 flex-row gap-2">
          <Skeleton className="h-16 flex-1" />
          <Skeleton className="h-16 flex-1" />
          <Skeleton className="h-16 flex-1" />
        </View>
        <Skeleton className="mt-3 h-12" />
        <Skeleton className="mt-2 h-12" />
      </View>
    )
  } else if (session.isError) {
    body = (
      <View className="mt-3 gap-2">
        <IconText>Không tải được buổi này: {session.error.message}</IconText>
        <Button variant="secondary" size="sm" className="self-start" onPress={() => session.refetch()}>
          Thử lại
        </Button>
      </View>
    )
  } else if (!session.data) {
    body = (
      <IconText icon={Minus} tone="muted" className="mt-3">
        Không có dữ liệu set của buổi này.
      </IconText>
    )
  } else {
    const summary = summarizeSession(session.data, workout.exercises)
    body = (
      <>
        <View className="mt-3 flex-row gap-2">
          <Stat value={summary.minutes === null ? "—" : String(summary.minutes)} label="phút" />
          <Stat value={formatNumber(summary.totalKg)} label="kg tổng tạ" />
          <Stat value={session.data.sessionRpe === null ? "—" : String(session.data.sessionRpe)} label="RPE buổi" />
        </View>
        <View className="mt-1">
          {summary.rows.map(({ exercise, sets, loads }, i) => (
            <View key={exercise.id} className={cn("py-2.5", i > 0 && "border-t border-border")}>
              <View className="flex-row justify-between gap-2">
                <Text className="flex-1 text-sm text-text">{exercise.exerciseName}</Text>
                <Text className="text-sm text-text-muted" style={NUM}>
                  {loads.map((l) => formatKg(l)).join(" → ")}
                </Text>
              </View>
              <View className="mt-1.5 flex-row flex-wrap items-center justify-end gap-1.5">
                <Text className="mr-auto text-[11px] text-text-muted" style={NUM}>
                  Mục tiêu {exercise.targetSets}×{exercise.targetReps}
                </Text>
                {sets.length === 0 && (
                  <IconText icon={Minus} tone="muted" small>
                    Không tập
                  </IconText>
                )}
                {sets.map((s) =>
                  s.skipped ? (
                    <View key={s.setIndex} className="rounded-sm bg-surface-2 px-1.5 py-1">
                      <Text className="text-[11px] text-text-muted">{skipText(s.skipReason)}</Text>
                    </View>
                  ) : (
                    <View
                      key={s.setIndex}
                      accessibilityLabel={s.loadKg === null ? undefined : `${s.reps ?? "—"} rep, ${formatKg(s.loadKg)}`}
                      className={cn(
                        "h-[26px] min-w-7 items-center justify-center rounded-sm px-1.5",
                        s.short ? "bg-warn-tint" : "bg-success-tint",
                      )}
                    >
                      <Text className={cn("text-[13px] font-bold", s.short ? "text-warn" : "text-success")} style={NUM}>
                        {s.reps ?? "—"}
                      </Text>
                    </View>
                  ),
                )}
              </View>
            </View>
          ))}
        </View>
      </>
    )
  }
  return (
    <CardShell cell={cell} workout={workout} pill={<Pill tone="success">Đã tập</Pill>}>
      {body}
      <Decisions workout={workout} />
    </CardShell>
  )
}

function NoWorkoutCard({ cell, workouts }: { cell: MonthCell; workouts: ScheduledWorkoutView[] }) {
  const dates = workouts.map((w) => w.scheduledOn).sort()
  const inProgram = cell.date >= dates[0] && cell.date <= dates[dates.length - 1]
  const next = inProgram ? nextPlannedAfter(workouts, cell.date) : null
  if (cell.isToday && inProgram) {
    return (
      <>
        <RestHero cell={cell} next={next} workouts={workouts} />
        <StretchBlock date={cell.date} />
      </>
    )
  }
  return (
    <View className="mt-3.5 items-center rounded-lg bg-surface p-5">
      <IconCircle icon={inProgram && cell.isRestDay ? BedDouble : CalendarMinus} size={48} iconSize={22} />
      <Text className="mt-2.5 text-center text-[15px] font-semibold text-text">
        {!inProgram ? "Ngoài thời gian chương trình" : cell.isRestDay ? "Ngày nghỉ" : "Không có buổi"}
      </Text>
      <Text className="text-center text-sm text-text-muted" style={NUM}>
        {dayTitle(cell.date)}
      </Text>
      {next && (
        <Text className="mt-2 text-center text-sm text-text-muted" style={NUM}>
          Buổi tới:{" "}
          <Text className="font-semibold text-text">
            Buổi {next.label ?? ""}, {WEEKDAY_SHORT[parseIso(next.scheduledOn).getDay()]}{" "}
            {dayTitle(next.scheduledOn).split(" ").pop()}
          </Text>
        </Text>
      )}
    </View>
  )
}

function CardShell({
  cell,
  workout,
  pill,
  children,
}: {
  cell: MonthCell
  workout: ScheduledWorkoutView
  pill: ReactNode
  children: ReactNode
}) {
  return (
    <View
      accessibilityLabel={dayTitle(cell.date)}
      className="mt-3.5 rounded-lg border border-border bg-surface p-3.5"
    >
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-[13px] font-semibold text-text-muted" style={NUM}>
          {dayTitle(cell.date)}
        </Text>
        {pill}
      </View>
      <Text className="mt-0.5 text-[19px] font-extrabold text-text">Buổi {workout.label ?? ""}</Text>
      {children}
    </View>
  )
}

const PILL_TONES = {
  accent: { box: "bg-accent-tint", text: "text-accent" },
  success: { box: "bg-success-tint", text: "text-success" },
  danger: { box: "bg-danger-tint", text: "text-danger" },
  muted: { box: "bg-surface-2", text: "text-text-muted" },
}

function Pill({ tone, children }: { tone: keyof typeof PILL_TONES; children: ReactNode }) {
  return (
    <View className={cn("rounded-full px-2 py-0.5", PILL_TONES[tone].box)}>
      <Text className={cn("text-[11px] font-bold", PILL_TONES[tone].text)}>{children}</Text>
    </View>
  )
}

function PlanList({ workout }: { workout: ScheduledWorkoutView }) {
  return (
    <View className="mt-2">
      {workout.exercises.map((ex, i) => (
        <View key={ex.id} className={cn("flex-row justify-between gap-2 py-2", i > 0 && "border-t border-border")}>
          <Text className="flex-1 text-sm text-text">{ex.exerciseName}</Text>
          <Target ex={ex} textClass="text-sm" />
        </View>
      ))}
    </View>
  )
}

/** Lý do đổi tải hiện NGAY TRONG THẺ ngày (§4 màn 4), kèm nút "cái này sai" cho mỗi quyết định. */
function Decisions({ workout }: { workout: ScheduledWorkoutView }) {
  const decisions = workout.exercises.filter((ex) => ex.loadDecision)
  if (decisions.length === 0) return null
  return (
    <View className="mt-2.5 gap-2">
      {decisions.map((ex) => (
        <View key={ex.id} className="flex-row gap-2">
          <LoadDeltaBadge decision={ex.loadDecision!} />
          <View className="flex-1">
            <Text className="text-xs leading-4 text-text-muted">
              {ex.exerciseName}: {decisionReason(ex.loadDecision!)}
            </Text>
            <View className="mt-1">
              <WrongFeedbackButton source={{ loadDecisionId: ex.loadDecision!.id }} />
            </View>
          </View>
        </View>
      ))}
    </View>
  )
}

function EditLink({ workout }: { workout: ScheduledWorkoutView }) {
  const colors = useColors()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        className="mt-2.5 h-10 w-full flex-row items-center justify-center gap-1.5 rounded-md"
      >
        <Pencil size={14} color={colors["text-muted"]} />
        <Text className="text-[13px] font-semibold text-text-muted">Sửa buổi này</Text>
      </Pressable>
      <WorkoutEditSheet workout={workout} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View className="flex-1 rounded-md bg-bg px-2.5 py-2">
      <Text className="text-lg font-bold text-text" style={NUM}>
        {value}
      </Text>
      <Text className="text-[11px] text-text-muted">{label}</Text>
    </View>
  )
}

