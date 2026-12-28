import { useState, type ReactNode } from "react"
import { Navigate, useParams } from "react-router"
import { BackLink } from "@/components/BackLink"
import { IconText } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { FlowScreen } from "@/components/UserShell"
import { cn } from "@/lib/cn"
import { useProfile } from "@/features/profile/api/useProfile"
import { loadableExercises, useCandidate } from "@/features/program/api/useCandidates"
import { useCreateProgram } from "@/features/program/api/useCreateProgram"
import { StickyAction } from "@/features/program/components/StickyAction"
import { defaultTrainingDays, WEEKDAYS } from "@/features/program/types/schema"
import { useOpenFirstWorkout } from "@/features/schedule/api/useSchedule"
import { toIso } from "@/features/schedule/utils/weeks"

const ALL_DAYS = WEEKDAYS.map((d) => d.value)

/**
 * Bước xếp lịch sau khi chọn chương trình (doc/mockup-chon-chuong-trinh, duyệt 12-28): ngày tập, ngày bắt đầu, mức
 * tạ khởi điểm. Hỏi "ngày TẬP" chứ không hỏi ngày nghỉ vì người dùng nghĩ theo ngày mình đi tập; API nhận restDays
 * nên đảo lại khi gửi. Mức tạ khởi điểm (A7) hỏi ở đây vì phải chọn chương trình rồi mới biết bài nào cần tạ.
 */
export function ProgramStartPage() {
  const { slug = "" } = useParams()
  const { isLoading, template } = useCandidate(slug)
  const profile = useProfile()
  const createProgram = useCreateProgram()
  const openFirstWorkout = useOpenFirstWorkout()
  // null = chưa đụng tới: lấy số buổi đã khai, giãn đều trong tuần.
  const [picked, setPicked] = useState<number[] | null>(null)
  // Ngày theo giờ máy: toISOString là giờ UTC, ở Việt Nam trước 7 giờ sáng sẽ ra ngày hôm qua.
  const [startDate, setStartDate] = useState(() => toIso(new Date()))
  const [loads, setLoads] = useState<Record<string, string>>({})

  if (isLoading || profile.isLoading) return <StartSkeleton />
  if (!template) return <Navigate to="/program" replace />

  const trainingDays = picked ?? defaultTrainingDays(template, profile.data?.sessionsPerWeek)
  const loadable = loadableExercises(template)

  return (
    <FlowScreen>
      <BackLink to={`/program/${template.slug}`}>{template.name}</BackLink>
      <h1 className="mt-3 text-page leading-tight font-extrabold tracking-[-0.02em]">Xếp lịch tập</h1>

      <SectionTitle>
        Ngày tập trong tuần
        <span className="num font-bold text-[var(--color-text)]">{trainingDays.length} buổi</span>
      </SectionTitle>
      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((d) => {
          const on = trainingDays.includes(d.value)
          return (
            <label
              key={d.value}
              className={cn(
                "grid h-11 cursor-pointer place-items-center rounded-[var(--radius-md)] text-meta has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-accent)]",
                on
                  ? "bg-[var(--color-accent)] font-bold text-[var(--color-accent-fg)]"
                  : "bg-[var(--color-surface)] text-[var(--color-text-muted)]",
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={(e) =>
                  setPicked(e.target.checked ? [...trainingDays, d.value] : trainingDays.filter((v) => v !== d.value))
                }
              />
              {d.label}
            </label>
          )
        })}
      </div>
      {trainingDays.length === 0 && <IconText className="mt-2 text-xs">Chọn ít nhất một ngày tập.</IconText>}

      <Label htmlFor="startDate" className="section-title mt-7 mb-2.5 block">
        Ngày bắt đầu
      </Label>
      <Input id="startDate" type="date" className="num" value={startDate} onChange={(e) => setStartDate(e.target.value)} />

      {/* Chương trình tay không không có bài nào cần tạ: bỏ cả mục, không để tiêu đề trơ. */}
      {loadable.length > 0 && (
        <>
          <SectionTitle>Mức tạ khởi điểm</SectionTitle>
          <p className="-mt-0.5 mb-2.5 text-meta leading-relaxed text-[var(--color-text-muted)]">
            Mức bạn làm 2 set mà còn dư sức. Bỏ trống thì lịch không gợi ý tạ.
          </p>
          <div className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-3.5">
            {loadable.map((exercise) => (
              <div key={exercise.slug} className="flex items-center gap-3 border-t border-[var(--color-border)] py-2.5 first:border-t-0">
                <Label htmlFor={`load-${exercise.slug}`} className="flex-1 text-title font-medium text-[var(--color-text)]">
                  {exercise.name}
                </Label>
                <div className="relative w-24 flex-none">
                  <Input
                    id={`load-${exercise.slug}`}
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={0}
                    className="num h-10 bg-[var(--color-bg)] pr-9 text-right font-semibold"
                    value={loads[exercise.slug] ?? ""}
                    onChange={(e) => setLoads((prev) => ({ ...prev, [exercise.slug]: e.target.value }))}
                  />
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-meta text-[var(--color-text-muted)]"
                  >
                    kg
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {createProgram.isError && (
        <IconText className="mt-3">Tạo chương trình thất bại: {createProgram.error.message}</IconText>
      )}

      <StickyAction>
        <Button
          className="w-full"
          // Còn khoá sau khi tạo xong: lúc đang lấy lịch mới để chuyển trang, bấm lần nữa
          // sẽ tạo chương trình thứ hai và dừng chương trình vừa tạo.
          disabled={createProgram.isPending || createProgram.isSuccess || trainingDays.length === 0}
          onClick={() =>
            createProgram.mutate(
              {
                templateId: template.id,
                restDays: ALL_DAYS.filter((d) => !trainingDays.includes(d)),
                startDate,
                startingLoadsBySlug: Object.fromEntries(
                  Object.entries(loads)
                    .filter(([, value]) => value !== "")
                    .map(([slug, value]) => [slug, Number(value)]),
                ),
              },
              // Không còn màn "Xong": vào thẳng Lịch ở buổi đầu tiên.
              { onSuccess: openFirstWorkout },
            )
          }
        >
          {createProgram.isPending ? "Đang tạo…" : "Bắt đầu chương trình"}
        </Button>
      </StickyAction>
    </FlowScreen>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="section-title mt-7 mb-2.5 flex items-baseline justify-between">{children}</h2>
}

/** Cùng khung với màn xếp lịch: nút lùi, tiêu đề, hàng ngày trong tuần, ô ngày bắt đầu. */
function StartSkeleton() {
  return (
    <FlowScreen>
      <div role="status" aria-label="Đang tải">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-4 h-8 w-44" />
        <Skeleton className="mt-8 h-3.5 w-32" />
        <Skeleton className="mt-3 h-11 w-full" />
        <Skeleton className="mt-8 h-3.5 w-24" />
        <Skeleton className="mt-3 h-12 w-full" />
      </div>
    </FlowScreen>
  )
}
