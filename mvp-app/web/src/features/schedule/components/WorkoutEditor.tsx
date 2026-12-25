import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react"
import { Plus, X } from "lucide-react"
import { Sheet, SHEET_FOCUS, SheetHeader } from "@/components/ui/sheet"
import { ExercisePicker } from "@/features/schedule/components/ExercisePicker"
import { useExercises } from "@/features/exercise/api/useExercises"
import { IconText } from "@/components/StatusViews"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/cn"
import { formatDayMonth } from "@/lib/format"
import { diffDraft, nudge, toDraft, type DraftRow } from "@/features/schedule/utils/editDraft"
import { shortDayTitle } from "@/features/schedule/utils/programDays"
import type { ScheduledExerciseView, ScheduledWorkoutView } from "@/features/schedule/types"
import {
  useAddScheduledExercise,
  useEditProgramDay,
  useRemoveScheduledExercise,
  useUpdateScheduledExercise,
  type ExerciseTarget,
} from "@/features/schedule/api/useEditSchedule"

type SaveFn = (
  changes: ReturnType<typeof diffDraft>,
  setRows: Dispatch<SetStateAction<DraftRow[]>>,
) => Promise<void>

/**
 * Khung "Sửa buổi này" của màn Lịch (doc/design-ui-m3-v1.md §3). Sửa ĐÚNG buổi này:
 * backend chỉ đổi dòng scheduled_exercises của buổi đang mở, các buổi khác giữ
 * nguyên. Mở cho buổi PLANNED; buổi đã tập backend trả 409.
 */
export function WorkoutEditSheet({
  workout,
  open,
  onClose,
}: {
  workout: ScheduledWorkoutView
  open: boolean
  onClose: () => void
}) {
  const [saving, setSaving] = useState(false)
  const update = useUpdateScheduledExercise()
  const add = useAddScheduledExercise()
  const remove = useRemoveScheduledExercise()

  // Xoá và sửa mỗi lời gọi một dòng riêng nên gửi cùng lúc; thêm bài thì lần lượt để giữ đúng thứ tự. Mỗi bước xong
  // thì ghi vào nháp, để lỗi giữa chừng rồi bấm Lưu lại không xoá lại bài đã xoá hay thêm trùng bài đã thêm.
  const save: SaveFn = async (changes, setRows) => {
    const sent = await Promise.allSettled([
      ...changes.removes.map(async (id) => {
        await remove.mutateAsync(id)
        setRows((prev) => prev.filter((r) => r.id !== id))
      }),
      ...changes.updates.map((r) =>
        update.mutateAsync({
          id: r.id!,
          targetSets: r.sets,
          targetReps: r.reps,
          targetRepsMax: r.repsMax,
          targetLoadKg: r.loadKg,
          restSeconds: r.restSeconds,
        }),
      ),
    ])
    // Chờ mọi lời gọi trả lời rồi mới báo lỗi: báo sớm thì người tập bấm Lưu lại khi vẫn còn lời gọi đang chạy.
    const failed = sent.find((s) => s.status === "rejected")
    if (failed) throw failed.reason
    for (const r of changes.adds) {
      const created = await add.mutateAsync({
        workoutId: workout.id,
        exerciseId: r.exerciseId,
        targetSets: r.sets,
        targetReps: r.reps,
        targetRepsMax: r.repsMax,
        targetLoadKg: r.loadKg,
        restSeconds: null,
      })
      setRows((prev) => prev.map((x) => (x.key === r.key ? { ...x, id: created.id } : x)))
    }
  }

  return (
    <Sheet open={open} onClose={onClose} label={`Sửa buổi ${workout.label ?? ""}`} dismissible={!saving}>
      {/* Thân khung mount lại mỗi lần mở (Sheet chỉ render con khi đã mở): nháp luôn bắt đầu từ lịch hiện tại. */}
      <EditBody
        title={`Sửa buổi ${workout.label ?? ""}`}
        subtitle={`${formatDayMonth(workout.scheduledOn)} · chỉ buổi này`}
        exercises={workout.exercises}
        onSave={save}
        onClose={onClose}
        saving={saving}
        setSaving={setSaving}
      />
    </Sheet>
  )
}

/**
 * "Sửa buổi {nhãn}" ở màn Chương trình (doc/design-chuong-trinh-v1.md §3.1): áp cho mọi buổi
 * mở cùng nhãn. Một lời gọi, một transaction: lỗi thì không buổi nào đổi, nháp giữ để Lưu lại.
 */
export function ProgramDayEditSheet({
  label,
  remaining,
  workout,
  open,
  onClose,
}: {
  label: string
  remaining: number
  workout: ScheduledWorkoutView
  open: boolean
  onClose: () => void
}) {
  const [saving, setSaving] = useState(false)
  const edit = useEditProgramDay()
  const target = (r: DraftRow): ExerciseTarget => ({
    exerciseId: r.exerciseId,
    targetSets: r.sets,
    targetReps: r.reps,
    targetRepsMax: r.repsMax,
    targetLoadKg: r.loadKg,
  })
  const save: SaveFn = async (changes) => {
    // diffDraft chỉ trả id có trong danh sách gốc, nên tra ra exerciseId luôn có.
    const exerciseOf = new Map(workout.exercises.map((e) => [e.id, e.exerciseId]))
    await edit.mutateAsync({
      label,
      remove: changes.removes.map((id) => exerciseOf.get(id)!),
      update: changes.updates.map(target),
      add: changes.adds.map(target),
    })
  }
  return (
    <Sheet open={open} onClose={onClose} label={`Sửa buổi ${label}`} dismissible={!saving}>
      <EditBody
        title={`Sửa buổi ${label}`}
        subtitle={`Áp cho ${remaining} buổi ${label} còn lại, từ ${shortDayTitle(workout.scheduledOn)}.`}
        exercises={workout.exercises}
        onSave={save}
        onClose={onClose}
        saving={saving}
        setSaving={setSaving}
      />
    </Sheet>
  )
}

function EditBody({
  title,
  subtitle,
  exercises: original,
  onSave,
  onClose,
  saving,
  setSaving,
}: {
  title: string
  subtitle: ReactNode
  exercises: ScheduledExerciseView[]
  onSave: SaveFn
  onClose: () => void
  saving: boolean
  setSaving: (saving: boolean) => void
}) {
  const exercises = useExercises()
  const [rows, setRows] = useState<DraftRow[]>(() => toDraft(original))
  const [error, setError] = useState<string | null>(null)
  // Trang con "Thêm bài" trong cùng khung: nháp giữ nguyên khi qua lại.
  const [picking, setPicking] = useState(false)
  // Thân khung mount lại khi rời trang con: trả focus cho nút Thêm bài, không để rơi về body.
  const [fromPicker, setFromPicker] = useState(false)
  const closePicker = () => {
    setPicking(false)
    setFromPicker(true)
  }
  // Esc ở trang con là "Quay lại": để <dialog> nhận thì đóng cả khung, mất nháp đang sửa. Bắt ở sự kiện cancel
  // của <dialog> chứ không ở keydown: bấm vào chỗ trống thì focus rời trang con, keydown không đi qua đây nữa.
  const pickerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!picking) return
    const dialog = pickerRef.current?.closest("dialog")
    const back = (e: Event) => {
      e.preventDefault()
      setPicking(false)
      setFromPicker(true)
    }
    dialog?.addEventListener("cancel", back)
    return () => dialog?.removeEventListener("cancel", back)
  }, [picking])

  const changes = diffDraft(original, rows)
  const dirty = changes.updates.length + changes.adds.length + changes.removes.length > 0
  // Không cho thêm bài đã có trong buổi: set_logs khoá theo (buổi, bài, số set), hai dòng
  // cùng bài sẽ đè set của nhau khi tập.
  const taken = new Set(rows.filter((r) => !r.removed).map((r) => r.exerciseId))
  const active = exercises.data?.filter((e) => e.active && !taken.has(e.id)) ?? []

  function patch(key: string, fn: (row: DraftRow) => DraftRow) {
    setRows((prev) => prev.map((r) => (r.key === key ? fn(r) : r)))
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await onSave(changes, setRows)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lưu thất bại")
    } finally {
      setSaving(false)
    }
  }

  if (picking) {
    return (
      <>
        <SheetHeader title="Thêm bài" cancelLabel="Quay lại" onCancel={closePicker} />
        <div ref={pickerRef} className="overflow-y-auto px-4 pb-7">
          <ExercisePicker
            autoFocus
            exercises={active}
            onPick={(picked) => {
              setRows((prev) => [
                ...prev,
                {
                  key: `new-${picked.id}-${prev.length}`,
                  id: null,
                  exerciseId: picked.id,
                  name: picked.nameEn,
                  sets: 3,
                  reps: 8,
                  repsMax: 12,
                  loadKg: null,
                  restSeconds: null,
                  removed: false,
                },
              ])
              closePicker()
            }}
          />
        </div>
      </>
    )
  }

  return (
    <>
      <SheetHeader
        title={title}
        confirmLabel={saving ? "Đang lưu…" : "Lưu"}
        confirmDisabled={!dirty || saving}
        onCancel={() => !saving && onClose()}
        onConfirm={save}
      />
      <p className="num flex-none px-4 pb-2.5 text-center text-xs leading-relaxed text-[var(--color-text-muted)]">
        {subtitle}
      </p>
      <div className="overflow-y-auto px-4 pb-7">
        {rows
          .filter((r) => !r.removed)
          .map((r) => (
            <div key={r.key} className="mt-2.5 rounded-[var(--radius-lg)] bg-[var(--color-bg)] p-3 first:mt-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-title font-bold">{r.name}</span>
                <button
                  type="button"
                  aria-label={`Xoá ${r.name} khỏi buổi này`}
                  onClick={() => patch(r.key, (row) => ({ ...row, removed: true }))}
                  className={cn(
                    "-m-1.5 grid size-11 place-items-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)]",
                    SHEET_FOCUS,
                  )}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <Stepper label="Set" value={String(r.sets)} onStep={(d) => patch(r.key, (row) => nudge(row, "sets", d))} />
                <Stepper
                  label="Tạ (kg)"
                  value={r.loadKg === null ? "—" : String(r.loadKg).replace(".", ",")}
                  onStep={(d) => patch(r.key, (row) => nudge(row, "loadKg", d))}
                />
                <Stepper label="Rep từ" value={String(r.reps)} onStep={(d) => patch(r.key, (row) => nudge(row, "reps", d))} />
                <Stepper
                  label="Rep đến"
                  value={String(r.repsMax)}
                  onStep={(d) => patch(r.key, (row) => nudge(row, "repsMax", d))}
                />
              </div>
            </div>
          ))}

        {exercises.isLoading && (
          <div role="status" aria-label="Đang tải">
            <Skeleton className="mt-3 h-12 rounded-[var(--radius-lg)]" />
          </div>
        )}
        {exercises.isError && <IconText className="mt-3">{exercises.error.message}</IconText>}
        {active.length > 0 && (
          <button
            type="button"
            autoFocus={fromPicker}
            onClick={() => setPicking(true)}
            className={cn(
              "mt-3 flex h-12 w-full items-center justify-center gap-1.5 rounded-[var(--radius-lg)] border-[1.5px] border-dashed border-[var(--color-border)] text-title font-bold",
              SHEET_FOCUS,
            )}
          >
            <Plus className="size-4.5" aria-hidden />
            Thêm bài
          </button>
        )}

        {error && <IconText className="mt-2">Lưu thất bại: {error}</IconText>}
      </div>
    </>
  )
}

function Stepper({
  label,
  value,
  onStep,
}: {
  label: string
  value: string
  onStep: (dir: 1 | -1) => void
}) {
  const button = cn(
    "grid size-10 place-items-center rounded-[var(--radius-sm)] bg-[var(--color-surface-2)] text-lg font-bold",
    SHEET_FOCUS,
  )
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-[var(--color-text-muted)]">{label}</div>
      <div className="flex h-11 items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-0.5">
        <button type="button" aria-label={`Giảm ${label}`} className={button} onClick={() => onStep(-1)}>
          −
        </button>
        <span className="num text-title font-extrabold" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={`Tăng ${label}`} className={button} onClick={() => onStep(1)}>
          +
        </button>
      </div>
    </div>
  )
}
