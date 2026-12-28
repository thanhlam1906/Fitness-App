import { useEffect, useState } from "react"
import { Check, Shuffle } from "lucide-react"
import { ExerciseImage } from "@/components/ExerciseImage"
import { LoadDeltaBadge } from "@/components/LoadDeltaBadge"
import { Button } from "@/components/ui/button"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { IconText } from "@/components/StatusViews"
import { cn } from "@/lib/cn"
import { exerciseImageUrl } from "@/lib/exerciseImage"
import { formatKg } from "@/lib/format"
import { WrongFeedbackButton } from "@/features/feedback/components/WrongFeedbackButton"
import type { ScheduledExerciseView } from "@/features/schedule/types"
import { SKIP_REASONS, type SetLogResponse } from "@/features/workout/types"
import { skipText } from "@/features/workout/utils/exerciseLogger"
import { useLogSet, useSubstitute, useSubstitutes } from "@/features/workout/api/useWorkoutSession"
import { lastLoadKg } from "@/features/workout/utils/exerciseLogger"

/**
 * §5.3 ke-hoach-chi-tiet-chuc-nang-v1.md — log rep/tải từng set, RPE hỏi mềm ở
 * set cuối bài, nút bỏ set kèm lý do, và thay bài khi thiếu thiết bị (§5.5).
 *
 * §3.4 concept-frontend-v1.md: SỐ TẢI là nội dung chính của màn này, không phải
 * nhãn. Design đẩy nó lên 64px — to gấp đôi mọi thứ quanh nó, liếc một cái là
 * thấy khi đang cầm tạ.
 *
 * Chỉ set đang làm mới mở ra thành thẻ có nút bấm; set đã xong và set chưa tới
 * thu lại thành một dòng. Giữa buổi chỉ có một việc phải làm.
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
    <div>
      <div className="mt-5 text-stat font-bold">{exercise.exerciseName}</div>
      {exercise.substitutedFromName && (
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">
          thay cho {exercise.substitutedFromName}
        </p>
      )}

      <CoachingPanel exercise={exercise} />

      {/* Chưa có tạ gợi ý thì số to là rep: một dấu "—" to cạnh ô Tạ đang ghi 0 đọc như hai số nói ngược nhau. */}
      <div className="mt-1.5 flex items-end gap-2.5">
        <span className="num text-[length:var(--text-load)] leading-none font-extrabold tracking-[-0.03em]">
          {exercise.targetLoadKg == null ? reps : formatKg(exercise.targetLoadKg).replace(" kg", "")}
        </span>
        <span className="num pb-2 text-lg font-semibold text-[var(--color-text-muted)]">
          {exercise.targetLoadKg == null ? "rep" : `kg × ${reps} rep`}
        </span>
      </div>

      {exercise.loadDecision && (
        <div className="mt-2">
          <div className="flex items-baseline gap-2">
            <LoadDeltaBadge decision={exercise.loadDecision} />
            <span className="text-xs text-[var(--color-text-muted)]">
              {exercise.loadDecision.messageVi}
            </span>
          </div>
          {/* Bất biến: mọi góp ý do máy sinh ra có nút "cái này sai", kể cả lý do đổi tải giữa buổi. */}
          <div className="mt-1">
            <WrongFeedbackButton source={{ loadDecisionId: exercise.loadDecision.id }} />
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-2">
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
      </div>

      <SubstitutePanel exercise={exercise} taken={taken} />
    </div>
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
  const done = logged != null
  const trained = done && !logged.skipped
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-[var(--radius-md)] bg-[var(--color-surface)] px-3.5 py-3 text-sm",
        !done && "text-[var(--color-text-muted)]",
      )}
    >
      <span className="w-11 text-xs text-[var(--color-text-muted)]">Set {setIndex}</span>
      {logged?.skipped ? (
        <span className="flex-1 first-letter:uppercase">{skipText(logged.skipReason)}</span>
      ) : (
        <span className="num flex flex-1 gap-3">
          <span>{logged?.reps ?? targetReps} rep</span>
          {(logged?.loadKg ?? targetLoadKg) != null && (
            <span className="font-semibold">{formatKg(logged?.loadKg ?? targetLoadKg)}</span>
          )}
        </span>
      )}
      {trained ? (
        <span className="num text-[var(--color-success)]">
          {logged.rpe != null ? `RPE ${logged.rpe}` : ""}
          <Check aria-hidden className="ml-1 inline size-4 align-[-3px]" strokeWidth={3} />
        </span>
      ) : (
        <span>—</span>
      )}
    </div>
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
  const logSet = useLogSet(scheduledWorkoutId, sessionId)
  const [reps, setReps] = useState(targetReps)
  const [loadKg, setLoadKg] = useState(defaultLoadKg ?? 0)
  const [rpe, setRpe] = useState<number | "">("")
  const [skipping, setSkipping] = useState(false)
  const [skipReason, setSkipReason] = useState("TIRED")

  function save() {
    logSet.mutate({
      exerciseId,
      setIndex,
      targetReps,
      reps: skipping ? null : reps,
      loadKg: skipping ? null : loadKg,
      rpe: isLastSet && rpe !== "" ? rpe : null,
      skipped: skipping,
      skipReason: skipping ? skipReason : null,
    })
  }

  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-title font-bold">Set {setIndex}</span>
        {restSeconds != null && (
          <span className="num text-xs text-[var(--color-text-muted)]">
            nghỉ {formatRest(restSeconds)}
          </span>
        )}
      </div>

      {skipping ? (
        <div className="mt-3.5">
          <label htmlFor={`skip-${exerciseId}-${setIndex}`} className="text-xs font-medium text-[var(--color-text-muted)]">
            Lý do bỏ set
          </label>
          <select
            id={`skip-${exerciseId}-${setIndex}`}
            className="mt-1.5 h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-base"
            value={skipReason}
            onChange={(e) => setSkipReason(e.target.value)}
          >
            {SKIP_REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <>
          {/* Mỗi ô một hàng: hai ô cạnh nhau ở màn 375px chỉ còn ~34px cho số, "62.5" bị cắt. */}
          <div className="mt-3 flex flex-col gap-2.5">
            <NumberStepper
              label="Rep"
              id={`reps-${exerciseId}-${setIndex}`}
              value={reps}
              step={1}
              min={0}
              onChange={setReps}
            />
            <NumberStepper
              label="Tạ (kg)"
              id={`load-${exerciseId}-${setIndex}`}
              value={loadKg}
              step={2.5}
              min={0}
              onChange={setLoadKg}
            />
          </div>
          {isLastSet && (
            /* RPE hỏi mềm: bỏ trống được, thiếu thì bài này chỉ chạy double progression */
            <div className="mt-3.5">
              <label htmlFor={`rpe-${exerciseId}-${setIndex}`} className="block text-xs font-medium text-[var(--color-text-muted)]">
                RPE set cuối (tuỳ chọn)
              </label>
              <input
                id={`rpe-${exerciseId}-${setIndex}`}
                type="number"
                min={1}
                max={10}
                placeholder="—"
                className="num mt-1.5 h-11 w-20 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-center text-base"
                value={rpe}
                onChange={(e) => setRpe(e.target.value === "" ? "" : Number(e.target.value))}
              />
            </div>
          )}
        </>
      )}

      <Button className="mt-4 w-full" onClick={save} disabled={logSet.isPending}>
        {logSet.isPending ? "Đang lưu…" : `Lưu set ${setIndex}`}
      </Button>

      <button
        type="button"
        onClick={() => setSkipping((s) => !s)}
        className={cn("mt-1 min-h-11 rounded-[var(--radius-sm)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text)]", SHEET_FOCUS)}
      >
        {skipping ? "Không bỏ nữa" : "Bỏ set này"}
      </button>
      {logSet.isError && (
        <IconText className="mt-2 text-xs">{logSet.error.message}</IconText>
      )}
    </div>
  )
}

/**
 * Nút − / + cỡ 44px cộng ô số gõ được: giữa buổi thì bấm dễ hơn gõ, nhưng tạ
 * lẻ (1,25 kg mỗi bên) vẫn phải nhập tay được.
 */
function NumberStepper({
  label,
  id,
  value,
  step,
  min,
  onChange,
}: {
  label: string
  id: string
  value: number
  step: number
  min: number
  onChange: (value: number) => void
}) {
  const button =
    cn(
      "size-11 flex-none rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] text-lg hover:border-[var(--color-text-muted)]",
      SHEET_FOCUS,
    )
  return (
    <div>
      <label htmlFor={id} className="text-xs font-medium text-[var(--color-text-muted)]">
        {label}
      </label>
      <div className="mt-1.5 flex items-center gap-2.5">
        <button
          type="button"
          aria-label={`Giảm ${label}`}
          className={button}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          −
        </button>
        <input
          id={id}
          type="number"
          step={step}
          min={min}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="num w-full min-w-0 bg-transparent text-center text-page font-bold outline-none"
        />
        <button
          type="button"
          aria-label={`Tăng ${label}`}
          className={button}
          onClick={() => onChange(value + step)}
        >
          +
        </button>
      </div>
    </div>
  )
}

function formatRest(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = `${seconds % 60}`.padStart(2, "0")
  return `${m}:${s}`
}

/**
 * §3.4/§4.1 concept-frontend-v1.md — số tải là nội dung chính của màn này,
 * không phải nhãn, nên khối ảnh + mô tả PHẢI mặc định đóng. Mở sẵn nghĩa là
 * đẩy ảnh cao 200px+ lên trên con số 64px mà design cố tình phóng to để liếc
 * một cái là thấy khi đang cầm tạ — phá đúng thứ design đang bảo vệ.
 *
 * Nút chỉ hiện khi mở ra có gì để xem, không dò được ảnh có tồn tại hay
 * không mà không thử tải, nên dò trước bằng Image() gốc trình duyệt.
 */
function CoachingPanel({ exercise }: { exercise: ScheduledExerciseView }) {
  const [open, setOpen] = useState(false)
  const hasDescription = !!exercise.description
  const [hasImage, setHasImage] = useState(false)

  useEffect(() => {
    const probe = new Image()
    probe.onload = () => setHasImage(true)
    probe.onerror = () => setHasImage(false)
    probe.src = exerciseImageUrl(exercise.exerciseSlug, "still", exercise.imageVersion)
  }, [exercise.exerciseSlug, exercise.imageVersion])

  if (!hasDescription && !hasImage) return null

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn("-my-3 min-h-11 rounded-[var(--radius-sm)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)]", SHEET_FOCUS)}
      >
        {open ? "Ẩn cách tập" : "Xem cách tập"}
      </button>
      {open && (
        <div className="mt-2.5">
          <ExerciseImage
            slug={exercise.exerciseSlug}
            version={exercise.imageVersion}
            alt={exercise.exerciseName}
            variant="large"
          />
          {hasDescription && (
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-text-muted)]">
              {exercise.description}
            </p>
          )}
        </div>
      )}
    </div>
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn("mt-1 min-h-11 rounded-[var(--radius-sm)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)]", SHEET_FOCUS)}
      >
        Thay bài
      </button>
    )
  }

  return (
    <div className="mt-3 space-y-2 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-3">
      <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
        {painSwap && "Đổi cho buổi này và các buổi sau. "}Set và rep giữ nguyên, tạ nhập lại.
      </p>
      {suggestions.isLoading && (
        // Khung của hàng nút bài gợi ý.
        <div role="status" aria-label="Đang tải" className="flex flex-wrap gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-8 w-24" />
        </div>
      )}
      {choices?.length === 0 && (
        <IconText icon={Shuffle} tone="muted" className="text-xs">
          Không có bài thay thế hợp thiết bị của bạn
        </IconText>
      )}
      <div className="flex flex-wrap gap-2">
        {choices?.slice(0, shown).map((s) => (
          <Button
            key={s.id}
            variant="secondary"
            size="sm"
            disabled={substitute.isPending}
            onClick={() =>
              substitute.mutate(
                { scheduledExerciseId: exercise.id, exerciseId: s.id },
                { onSuccess: () => setOpen(false) },
              )
            }
          >
            {s.nameEn}
          </Button>
        ))}
      </div>
      <div className="flex gap-5">
        {choices && choices.length > shown && (
          <button
            type="button"
            onClick={() => setShown(shown + SWAP_STEP)}
            className={cn("min-h-11 rounded-[var(--radius-sm)] text-xs font-semibold text-[var(--color-accent)]", SHEET_FOCUS)}
          >
            Xem thêm
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={cn("min-h-11 rounded-[var(--radius-sm)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)]", SHEET_FOCUS)}
        >
          Huỷ
        </button>
      </div>
      {substitute.isError && (
        <IconText className="text-xs">{substitute.error.message}</IconText>
      )}
    </div>
  )
}
