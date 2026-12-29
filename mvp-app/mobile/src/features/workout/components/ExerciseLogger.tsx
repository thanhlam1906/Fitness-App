import { useEffect, useState } from "react"
import { Image, Pressable, Text, TextInput, View } from "react-native"
import { Check, Shuffle } from "lucide-react-native"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import { SKIP_REASONS, type SetLogResponse } from "@/features/workout/types"
import { lastLoadKg, skipText } from "@/features/workout/utils/exerciseLogger"
import { cn } from "@/lib/cn"
import { exerciseImageUrl } from "@/lib/exerciseImage"
import { formatKg } from "@/lib/format"
import { ExerciseImage } from "~/components/ExerciseImage"
import { decisionReason, LoadDeltaBadge } from "~/components/LoadDeltaBadge"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { IconText } from "~/components/StatusViews"
import { WrongFeedbackButton } from "~/features/feedback/components/WrongFeedbackButton"
import { useLogSet, useSubstitute, useSubstitutes } from "~/features/workout/api/useWorkoutSession"
import { API_URL } from "~/lib/config"
import { cleanDecimal, parseDecimal } from "~/lib/number"
import { useColors } from "~/lib/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Log rep/tải từng set, RPE hỏi mềm ở set cuối bài, bỏ set kèm lý do, thay bài khi thiếu thiết bị
 * — bản mobile của ExerciseLogger web. SỐ TẢI là nội dung chính (64px), liếc một cái là thấy khi
 * đang cầm tạ. Chỉ set đang làm mới mở thành thẻ có nút bấm; còn lại thu thành một dòng.
 */
export function ExerciseLogger({
  exercise,
  scheduledWorkoutId,
  sessionId,
  loggedSets,
  taken,
}: {
  exercise: ScheduledExerciseView
  scheduledWorkoutId: string
  sessionId: string
  loggedSets: SetLogResponse[]
  /** Mã các bài không đưa ra khi thay bài (takenForSwap). */
  taken: Set<string>
}) {
  const setIndexes = Array.from({ length: exercise.targetSets }, (_, i) => i + 1)
  // Set đang làm = set đầu tiên chưa log. Xong hết thì không set nào nổi lên.
  const activeSetIndex = setIndexes.find((i) => !loggedSets.some((s) => s.setIndex === i))
  const reps =
    exercise.targetRepsMax > exercise.targetReps
      ? `${exercise.targetReps}–${exercise.targetRepsMax}`
      : `${exercise.targetReps}`

  return (
    <View>
      <Text className="mt-5 text-[22px] font-bold text-text">{exercise.exerciseName}</Text>
      {exercise.substitutedFromName && (
        <Text className="mt-1 text-xs text-text-muted">thay cho {exercise.substitutedFromName}</Text>
      )}

      <CoachingPanel exercise={exercise} />

      {/* Chưa có tạ gợi ý thì số to là rep: một dấu "—" to cạnh ô Tạ đang ghi 0 đọc như hai số nói ngược nhau. */}
      <View className="mt-1.5 flex-row items-end gap-2.5">
        <Text className="text-[64px] font-extrabold leading-[64px] tracking-[-2px] text-text" style={NUM}>
          {exercise.targetLoadKg == null ? reps : formatKg(exercise.targetLoadKg).replace(" kg", "")}
        </Text>
        <Text className="pb-2 text-xl font-semibold text-text-muted" style={NUM}>
          {exercise.targetLoadKg == null ? "rep" : `kg × ${reps} rep`}
        </Text>
      </View>

      {exercise.loadDecision && (
        <View className="mt-2 gap-1">
          <View className="flex-row items-baseline gap-2">
            <LoadDeltaBadge decision={exercise.loadDecision} />
            <Text className="flex-1 text-xs text-text-muted">{decisionReason(exercise.loadDecision)}</Text>
          </View>
          {/* Bất biến: mọi góp ý do máy sinh ra có nút "cái này sai" — kể cả lý do đổi tải giữa buổi. */}
          <WrongFeedbackButton source={{ loadDecisionId: exercise.loadDecision.id }} />
        </View>
      )}

      <View className="mt-6 gap-2">
        {setIndexes.map((setIndex) => {
          const logged = loggedSets.find((s) => s.setIndex === setIndex)
          return setIndex === activeSetIndex ? (
            <ActiveSet
              // Kèm mã bài: vừa "Thay bài" thì ô nhập làm mới, không giữ mức tạ của bài cũ.
              key={`${exercise.exerciseId}-${setIndex}`}
              scheduledWorkoutId={scheduledWorkoutId}
              sessionId={sessionId}
              exerciseId={exercise.exerciseId}
              setIndex={setIndex}
              isLastSet={setIndex === exercise.targetSets}
              targetReps={exercise.targetRepsMax}
              defaultLoadKg={exercise.targetLoadKg ?? lastLoadKg(loggedSets)}
              restSeconds={exercise.restSeconds}
            />
          ) : (
            <SetSummaryRow
              key={setIndex}
              setIndex={setIndex}
              logged={logged}
              targetReps={exercise.targetReps}
              targetLoadKg={exercise.targetLoadKg}
            />
          )
        })}
      </View>

      <SubstitutePanel exercise={exercise} taken={taken} />
    </View>
  )
}

/** Set đã xong hoặc chưa tới — một dòng, không nút. */
function SetSummaryRow({
  setIndex,
  logged,
  targetReps,
  targetLoadKg,
}: {
  setIndex: number
  logged: SetLogResponse | undefined
  targetReps: number
  targetLoadKg: number | null
}) {
  const colors = useColors()
  const done = logged != null
  const trained = done && !logged.skipped
  return (
    <View className="flex-row items-center gap-3 rounded-md bg-surface px-3.5 py-3">
      <Text className="w-11 text-xs text-text-muted">Set {setIndex}</Text>
      {logged?.skipped ? (
        <Text className="flex-1 text-sm text-text">
          {skipText(logged.skipReason).replace(/^b/, "B")}
        </Text>
      ) : (
        <View className="flex-1 flex-row gap-3">
          <Text className={cn("text-sm", done ? "text-text" : "text-text-muted")} style={NUM}>
            {logged?.reps ?? targetReps} rep
          </Text>
          {(logged?.loadKg ?? targetLoadKg) != null && (
            <Text className={cn("text-sm font-semibold", done ? "text-text" : "text-text-muted")} style={NUM}>
              {formatKg(logged?.loadKg ?? targetLoadKg)}
            </Text>
          )}
        </View>
      )}
      {trained ? (
        <View className="flex-row items-center gap-1">
          {logged.rpe != null && (
            <Text className="text-sm text-success" style={NUM}>
              RPE {logged.rpe}
            </Text>
          )}
          <Check size={16} strokeWidth={3} color={colors.success} />
        </View>
      ) : (
        <Text className="text-sm text-text-muted">—</Text>
      )}
    </View>
  )
}

function ActiveSet({
  scheduledWorkoutId,
  sessionId,
  exerciseId,
  setIndex,
  isLastSet,
  targetReps,
  defaultLoadKg,
  restSeconds,
}: {
  scheduledWorkoutId: string
  sessionId: string
  exerciseId: string
  setIndex: number
  isLastSet: boolean
  targetReps: number
  defaultLoadKg: number | null
  restSeconds: number | null
}) {
  const colors = useColors()
  const logSet = useLogSet(scheduledWorkoutId, sessionId)
  const [reps, setReps] = useState(targetReps)
  const [loadKg, setLoadKg] = useState(defaultLoadKg ?? 0)
  const [rpe, setRpe] = useState("")
  const [skipping, setSkipping] = useState(false)
  const [skipReason, setSkipReason] = useState<string>("TIRED")

  function save() {
    const rpeValue = Number(rpe)
    logSet.mutate({
      exerciseId,
      setIndex,
      targetReps,
      reps: skipping ? null : reps,
      loadKg: skipping ? null : loadKg,
      rpe: isLastSet && rpe !== "" && !Number.isNaN(rpeValue) ? rpeValue : null,
      skipped: skipping,
      skipReason: skipping ? skipReason : null,
    })
  }

  return (
    <View className="rounded-lg border border-border bg-surface-2 p-4">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-[15px] font-bold text-text">Set {setIndex}</Text>
        {restSeconds != null && (
          <Text className="text-xs text-text-muted" style={NUM}>
            nghỉ {formatRest(restSeconds)}
          </Text>
        )}
      </View>

      {skipping ? (
        <View className="mt-3.5">
          <Text className="text-xs font-medium text-text-muted">Lý do bỏ set</Text>
          {/* Web dùng <select>; 4 lựa chọn thì bấm một lần nhanh hơn mở danh sách. */}
          <View accessibilityRole="radiogroup" className="mt-1.5 flex-row flex-wrap gap-2">
            {SKIP_REASONS.map((r) => {
              const on = skipReason === r.value
              return (
                <Pressable
                  key={r.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setSkipReason(r.value)}
                  className={cn("h-10 justify-center rounded-full border px-3.5", on ? "border-accent bg-surface" : "border-border bg-surface")}
                >
                  <Text className={cn("text-sm", on ? "font-semibold text-text" : "text-text-muted")}>{r.label}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      ) : (
        <>
          {/* Mỗi ô một hàng: hai ô cạnh nhau ở màn 375px chỉ còn ~34px cho số, "62.5" bị cắt. */}
          <View className="mt-3 gap-2.5">
            <NumberStepper label="Rep" value={reps} step={1} min={0} onChange={setReps} />
            <NumberStepper label="Tạ (kg)" value={loadKg} step={2.5} min={0} decimal onChange={setLoadKg} />
          </View>
          {isLastSet && (
            // RPE hỏi mềm: bỏ trống được, thiếu thì bài này chỉ chạy double progression.
            <View className="mt-3.5">
              <Text className="text-xs font-medium text-text-muted">RPE set cuối (tuỳ chọn)</Text>
              <TextInput
                accessibilityLabel="RPE set cuối"
                keyboardType="number-pad"
                maxLength={2}
                placeholder="—"
                placeholderTextColor={colors["text-muted"]}
                className="mt-1.5 h-11 w-20 rounded-md border border-border bg-surface px-3 py-0 text-center text-base text-text"
                style={NUM}
                value={rpe}
                onChangeText={(t) => setRpe(t.replace(/\D/g, ""))}
              />
            </View>
          )}
        </>
      )}

      <Button className="mt-4 w-full" onPress={save} disabled={logSet.isPending}>
        {logSet.isPending ? "Đang lưu…" : `Lưu set ${setIndex}`}
      </Button>

      <Pressable
        accessibilityRole="button"
        onPress={() => setSkipping((s) => !s)}
        className="mt-1 min-h-11 items-center justify-center"
      >
        <Text className="text-sm text-text-muted">{skipping ? "Không bỏ nữa" : "Bỏ set này"}</Text>
      </Pressable>
      {logSet.isError && (
        <IconText small className="mt-2">
          {logSet.error.message}
        </IconText>
      )}
    </View>
  )
}

const showNumber = (v: number) => String(v).replace(".", ",")

/**
 * Nút − / + cỡ 44pt cộng ô số gõ được: giữa buổi thì bấm dễ hơn gõ, nhưng tạ lẻ (1,25 kg mỗi bên)
 * vẫn phải nhập tay được. Ô giữ chữ đang gõ riêng: gõ "62," mà ép ngay thành số thì mất dấu phẩy,
 * không gõ tiếp phần lẻ được.
 */
function NumberStepper({
  label,
  value,
  step,
  min,
  decimal,
  onChange,
}: {
  label: string
  value: number
  step: number
  min: number
  decimal?: boolean
  onChange: (value: number) => void
}) {
  const [text, setText] = useState(showNumber(value))
  // Nút −/+ đổi số từ ngoài ô: viết lại chữ cho khớp. Gõ tay thì số đã khớp chữ, không viết lại.
  useEffect(() => {
    setText((t) => {
      const typed = parseDecimal(t)
      return (Number.isNaN(typed) ? min : typed) === value ? t : showNumber(value)
    })
  }, [value, min])

  function bump(delta: number) {
    onChange(Math.max(min, Math.round((value + delta) * 100) / 100))
  }

  return (
    <View>
      <Text className="text-xs font-medium text-text-muted">{label}</Text>
      <View className="mt-1.5 flex-row items-center gap-2.5">
        <StepButton label={`Giảm ${label}`} onPress={() => bump(-step)}>
          −
        </StepButton>
        <TextInput
          accessibilityLabel={label}
          keyboardType={decimal ? "decimal-pad" : "number-pad"}
          selectTextOnFocus
          className="min-w-0 flex-1 text-center text-[26px] font-bold text-text"
          style={NUM}
          value={text}
          onChangeText={(t) => {
            const clean = decimal ? cleanDecimal(t) : t.replace(/\D/g, "")
            setText(clean)
            const n = parseDecimal(clean)
            // Ô trống là 0 như ô number của web: bấm "Lưu set" lúc đó không được lưu số cũ đang ẩn.
            onChange(Math.max(min, Number.isNaN(n) ? min : n))
          }}
          onBlur={() => setText(showNumber(value))}
        />
        <StepButton label={`Tăng ${label}`} onPress={() => bump(step)}>
          +
        </StepButton>
      </View>
    </View>
  )
}

function StepButton({ label, onPress, children }: { label: string; onPress: () => void; children: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="size-11 items-center justify-center rounded-md border border-border bg-surface active:border-text-muted"
    >
      <Text className="text-xl text-text">{children}</Text>
    </Pressable>
  )
}

function formatRest(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = `${seconds % 60}`.padStart(2, "0")
  return `${m}:${s}`
}

/**
 * Ảnh + mô tả cách tập PHẢI mặc định đóng: mở sẵn là đẩy ảnh lên trên con số 64px mà design cố
 * tình phóng to. Nút chỉ hiện khi mở ra có gì để xem — dò ảnh trước bằng Image.prefetch.
 */
function CoachingPanel({ exercise }: { exercise: ScheduledExerciseView }) {
  const [open, setOpen] = useState(false)
  const hasDescription = !!exercise.description
  const [hasImage, setHasImage] = useState(false)

  useEffect(() => {
    let alive = true
    Image.prefetch(`${API_URL}${exerciseImageUrl(exercise.exerciseSlug, "still", exercise.imageVersion)}`)
      .then((ok) => alive && setHasImage(ok))
      .catch(() => alive && setHasImage(false))
    return () => {
      alive = false
    }
  }, [exercise.exerciseSlug, exercise.imageVersion])

  if (!hasDescription && !hasImage) return null

  return (
    <View className="mt-2">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} className="-my-3 min-h-11 justify-center self-start">
        <Text className="text-xs text-text-muted">{open ? "Ẩn cách tập" : "Xem cách tập"}</Text>
      </Pressable>
      {open && (
        <View className="mt-2.5">
          <ExerciseImage
            slug={exercise.exerciseSlug}
            version={exercise.imageVersion}
            alt={exercise.exerciseName}
            variant="large"
          />
          {hasDescription && <Text className="mt-2 text-xs leading-5 text-text-muted">{exercise.description}</Text>}
        </View>
      )}
    </View>
  )
}

/** Một nhóm cơ có thể hơn trăm bài thay, giống nhất xếp trước: hiện từng 12 bài, không đổ hết ra màn tập. */
const SWAP_STEP = 12

/**
 * §5.5 — người dùng báo thiếu thiết bị, hệ thống đề xuất, NGƯỜI DÙNG xác nhận rồi mới đổi.
 * Bài đau hai buổi liền (quyết định SUBSTITUTE) thì mở sẵn danh sách, đổi là đổi cả các buổi sau.
 */
function SubstitutePanel({ exercise, taken }: { exercise: ScheduledExerciseView; taken: Set<string> }) {
  const painSwap = exercise.loadDecision?.direction === "SUBSTITUTE"
  const [open, setOpen] = useState(painSwap)
  const [shown, setShown] = useState(SWAP_STEP)
  const suggestions = useSubstitutes(open ? exercise.exerciseId : null)
  const choices = suggestions.data?.filter((s) => !taken.has(s.id))
  const substitute = useSubstitute()

  if (!open) {
    return (
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} className="mt-1 min-h-11 justify-center self-start">
        <Text className="text-xs text-text-muted">Thay bài</Text>
      </Pressable>
    )
  }

  return (
    <View className="mt-3 gap-2 rounded-md bg-surface p-3">
      {/* Khác web: tiêu đề nói luôn đổi cho những buổi nào, không có câu giải thích (người dùng chốt 12-25). */}
      <Text className="text-sm font-bold text-text">{painSwap ? "Thay bài từ buổi này trở đi" : "Thay bài buổi này"}</Text>
      {suggestions.isLoading && (
        // Khung của hàng nút bài gợi ý.
        <View accessible accessibilityLabel="Đang tải" className="flex-row flex-wrap gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-8 w-24" />
        </View>
      )}
      {choices?.length === 0 && (
        <IconText icon={Shuffle} tone="muted" small>
          Không có bài thay thế hợp thiết bị của bạn
        </IconText>
      )}
      <View className="flex-row flex-wrap gap-2">
        {choices?.slice(0, shown).map((s) => (
          <Button
            key={s.id}
            variant="secondary"
            size="sm"
            disabled={substitute.isPending}
            onPress={() =>
              substitute.mutate({ scheduledExerciseId: exercise.id, exerciseId: s.id }, { onSuccess: () => setOpen(false) })
            }
          >
            {s.nameEn}
          </Button>
        ))}
      </View>
      <View className="flex-row gap-5">
        {choices && choices.length > shown && (
          <Pressable accessibilityRole="button" onPress={() => setShown(shown + SWAP_STEP)} className="min-h-11 justify-center">
            <Text className="text-xs font-semibold text-accent">Xem thêm</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" onPress={() => setOpen(false)} className="min-h-11 justify-center">
          <Text className="text-xs text-text-muted">Huỷ</Text>
        </Pressable>
      </View>
      {substitute.isError && <IconText small>{substitute.error.message}</IconText>}
    </View>
  )
}
