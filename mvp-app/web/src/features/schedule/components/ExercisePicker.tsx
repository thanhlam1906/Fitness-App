import { useEffect, useRef, useState } from "react"
import { ChevronRight } from "lucide-react"
import { ExerciseImage } from "@/components/ExerciseImage"
import { ExerciseSearch, NoMatch } from "@/components/ExerciseSearch"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import type { ExerciseRow } from "@/features/exercise/types"
import { cn } from "@/lib/cn"
import { filterExercises, moreMatches, PICKER_LIMIT } from "@/lib/exerciseFilter"

/**
 * Chọn một bài trong khung trượt (sửa buổi, tự thiết kế lịch): ô tìm không dấu và chip nhóm cơ thay cho
 * ô chọn của điện thoại xổ ra cả ~40 bài (doc/design-gon-giao-dien-user-v1.md §6).
 * Đặt trong vùng cuộn của khung: ô tìm dính đầu khi cuộn danh sách.
 */
export function ExercisePicker({
  exercises,
  onPick,
  autoFocus = false,
}: {
  /** Đã theo thứ tự tên: máy chủ sắp sẵn. */
  exercises: ExerciseRow[]
  onPick: (exercise: ExerciseRow) => void
  /** Mở thành trang con trong khung: đưa focus vào ô tìm, nút vừa bấm đã unmount. */
  autoFocus?: boolean
}) {
  const [query, setQuery] = useState("")
  const [muscle, setMuscle] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  // Không dùng thuộc tính autoFocus: <dialog> showModal tự kéo focus về chính nó sau lần mount đầu.
  useEffect(() => {
    if (!autoFocus) return
    const id = requestAnimationFrame(() => searchRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [autoFocus])
  const matches = filterExercises(exercises, query, muscle)
  const visible = matches.slice(0, PICKER_LIMIT)
  const more = moreMatches(matches.length)

  return (
    <>
      <div className="sticky top-0 z-10 bg-[var(--color-surface)] pb-2">
        <ExerciseSearch inputRef={searchRef} exercises={exercises} query={query} muscle={muscle} onQuery={setQuery} onMuscle={setMuscle} />
      </div>
      <div className="mt-1 flex flex-col gap-1.5">
        {visible.length === 0 && (
          <NoMatch
            onClear={() => {
              setQuery("")
              setMuscle(null)
              searchRef.current?.focus()
            }}
          />
        )}
        {visible.map((exercise) => (
          <button
            key={exercise.id}
            type="button"
            onClick={() => onPick(exercise)}
            className={cn(
              "flex items-center gap-2.5 rounded-[var(--radius-md)] bg-[var(--color-bg)] p-2.5 text-left",
              SHEET_FOCUS,
            )}
          >
            <ExerciseImage slug={exercise.slug} version={exercise.updatedAt} alt="" variant="thumb" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-title font-semibold">{exercise.nameEn}</span>
              {exercise.nameVi && exercise.nameVi.toLowerCase() !== exercise.nameEn.toLowerCase() && (
                <span className="block truncate text-meta text-[var(--color-text-muted)]">{exercise.nameVi}</span>
              )}
            </span>
            <ChevronRight className="size-4.5 flex-none text-[var(--color-text-muted)]" aria-hidden />
          </button>
        ))}
        {more && <p className="px-1 pt-1.5 pb-1 text-meta text-[var(--color-text-muted)]">{more}</p>}
      </div>
    </>
  )
}
