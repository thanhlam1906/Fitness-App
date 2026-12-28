import { useState } from "react"
import { Link } from "react-router"
import { CloudOff, ListX, UserRound, type LucideIcon } from "lucide-react"
import { ApiError } from "@/api/client"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { FlowScreen } from "@/components/UserShell"
import { EQUIPMENT_OPTIONS } from "@/features/profile/types"
import { useProfile } from "@/features/profile/api/useProfile"
import { IconText, StatusBlock, type Tone } from "@/components/StatusViews"
import { cn } from "@/lib/cn"
import { defaultTrainingDays, WEEKDAYS } from "@/features/program/types/schema"
import { loadableExercises, useCandidates, type TemplateCandidate } from "@/features/program/api/useCandidates"
import { useOpenFirstWorkout } from "@/features/schedule/api/useSchedule"
import { useCreateProgram } from "@/features/program/api/useCreateProgram"

const ORDINALS = [
  "Đề xuất chính",
  "Phương án hai",
  "Phương án ba",
  "Phương án bốn",
  "Phương án năm",
  "Phương án sáu",
  "Phương án bảy",
  "Phương án tám",
]
const ALL_DAYS = WEEKDAYS.map((d) => d.value)

/**
 * Màn 3 concept-frontend-v1.md — đề xuất 1–2 template, XEM CẤU TRÚC TUẦN rồi
 * xác nhận, chọn ngày nghỉ.
 *
 * Design hỏi "ngày TẬP trong tuần" chứ không phải ngày nghỉ — người dùng nghĩ
 * theo ngày mình đi tập. API vẫn nhận restDays, đảo lại khi gửi.
 *
 * Bước 6 của onboarding ("mức tạ khởi điểm", A7) nằm ở đây: danh sách bài cần
 * nhập tạ chỉ biết được sau khi chọn template, nên hỏi ở đây thì người dùng
 * thấy đúng tên bài thay vì phải gõ slug.
 */
export function ProgramSelectionPage() {
  const candidates = useCandidates()
  const createProgram = useCreateProgram()
  const openFirstWorkout = useOpenFirstWorkout()
  const profile = useProfile()

  const [templateId, setTemplateId] = useState("")
  // Đặt lại mỗi lần chọn template, theo số buổi đã khai (defaultTrainingDays).
  const [trainingDays, setTrainingDays] = useState<number[]>([])
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10))
  const [loads, setLoads] = useState<Record<string, string>>({})

  const selected = candidates.data?.find((c) => c.id === templateId) ?? null
  const loadable = selected ? loadableExercises(selected) : []

  if (candidates.isLoading) {
    return <ProgramSkeleton />
  }

  if (candidates.isError) {
    const needsOnboarding = candidates.error instanceof ApiError && candidates.error.status === 404
    return (
      <EmptyState
        {...(needsOnboarding
          ? { icon: UserRound, title: "Cần hoàn tất hồ sơ trước" }
          : { icon: CloudOff, tone: "danger" as const, title: "Không tải được đề xuất", detail: candidates.error.message })}
        action={{ to: "/onboarding", label: needsOnboarding ? "Hoàn tất hồ sơ" : "Sửa thông tin" }}
      />
    )
  }

  if (candidates.data!.length === 0) {
    return (
      <EmptyState
        icon={ListX}
        title="Chưa có chương trình hợp thiết bị"
        action={{ to: "/settings/profile", label: "Mở hồ sơ" }}
      />
    )
  }

  const restDays = ALL_DAYS.filter((d) => !trainingDays.includes(d))
  // Không có template đúng số buổi thì nhóm lệch số buổi thành danh sách chính, không giấu đi.
  const exact = candidates.data!.filter((c) => c.matchesSessions)
  const others = candidates.data!.filter((c) => !c.matchesSessions)
  const main = exact.length > 0 ? exact : others
  const card = (template: TemplateCandidate, rank: string) => (
    <TemplateCard
      key={template.id}
      template={template}
      rank={rank}
      selected={template.id === templateId}
      onSelect={() => {
        setTemplateId(template.id)
        setTrainingDays(defaultTrainingDays(template, profile.data?.sessionsPerWeek))
      }}
    />
  )

  return (
    <FlowScreen>
      <h1 className="num text-page leading-tight font-extrabold tracking-[-0.02em]">
        {exact.length > 0 ? `${exact.length} chương trình phù hợp` : "Chọn chương trình gần nhất"}
      </h1>
      {exact.length === 0 && (
        <p className="mt-2 text-meta leading-relaxed text-[var(--color-text-muted)]">
          Chưa có chương trình đúng số buổi/tuần bạn chọn.
        </p>
      )}

      <div className="mt-5 space-y-3">
        {main.map((template, i) => card(template, ORDINALS[i] ?? `Phương án ${i + 1}`))}
      </div>

      {exact.length > 0 && others.length > 0 && (
        // Nhóm đúng số buổi ít thì mở sẵn: vd người có tạ đòn tập 6 buổi chỉ khớp bài tay
        // không, các template tạ đòn nằm ở đây. Nhiều thì gập lại cho danh sách đỡ dài.
        <details className="mt-5" open={exact.length < 3}>
          <summary className={cn("section-title cursor-pointer rounded-sm", SHEET_FOCUS)}>
            Số buổi khác
            <span className="num ml-1.5 inline-grid size-5 place-items-center rounded-full bg-[var(--color-surface-2)] align-[1px] text-2xs">
              {others.length}
            </span>
          </summary>
          {/* Không nhãn hạng: tiêu đề nhóm đã nói các chương trình này khác số buổi. */}
          <div className="mt-3 space-y-3">{others.map((template) => card(template, ""))}</div>
        </details>
      )}

      <Link to="/my-schedule" className={buttonVariants({ variant: "secondary", className: "mt-3 w-full" })}>
        Tự thiết kế lịch
      </Link>

      {selected && (
        <>
          <div className="section-title mt-6">Ngày tập trong tuần</div>
          <div className="mt-2.5 flex gap-1.5">
            {WEEKDAYS.map((d) => {
              const on = trainingDays.includes(d.value)
              return (
                <label
                  key={d.value}
                  className={cn(
                    "flex-1 cursor-pointer rounded-lg py-3 text-center text-meta",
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
                      setTrainingDays((prev) =>
                        e.target.checked
                          ? [...prev, d.value]
                          : prev.filter((v) => v !== d.value),
                      )
                    }
                  />
                  {d.label}
                </label>
              )
            })}
          </div>
          <p className="mt-2 text-2xs text-[var(--color-text-muted)]">
            Đổi được sau, không mất tiến độ.
          </p>
          {trainingDays.length === 0 && (
            <IconText className="mt-2 text-xs">Chọn ít nhất một ngày tập.</IconText>
          )}

          <div className="mt-5 space-y-1.5">
            <Label htmlFor="startDate">Ngày bắt đầu</Label>
            <Input
              id="startDate"
              type="date"
              className="num"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          {/* Template tay không không có bài nào cần tạ: bỏ cả mục, không để tiêu đề trơ. */}
          {loadable.length > 0 && (
            <>
              <div className="section-title mt-6">Mức tạ khởi điểm</div>
              <p className="mt-2 text-meta leading-relaxed text-[var(--color-text-muted)]">
                Mức bạn làm 2 set mà còn dư sức. Bỏ trống thì lịch không gợi ý tạ.
              </p>
              <div className="mt-3 space-y-3">
                {loadable.map((exercise) => (
                  <div key={exercise.slug} className="flex items-center gap-3">
                    <Label htmlFor={`load-${exercise.slug}`} className="flex-1 text-title">
                      {exercise.name}
                    </Label>
                    <Input
                      id={`load-${exercise.slug}`}
                      type="number"
                      step="0.5"
                      min={0}
                      placeholder="kg"
                      className="num w-28"
                      value={loads[exercise.slug] ?? ""}
                      onChange={(e) =>
                        setLoads((prev) => ({ ...prev, [exercise.slug]: e.target.value }))
                      }
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          {createProgram.isError && (
            <IconText className="mt-3">Tạo chương trình thất bại: {createProgram.error.message}</IconText>
          )}

          <div className="flex-1" />
          <Button
            className="mt-6 w-full"
            // Còn khoá sau khi tạo xong: lúc đang lấy lịch mới để chuyển trang, bấm lần nữa
            // sẽ tạo chương trình thứ hai và dừng chương trình vừa tạo.
            disabled={createProgram.isPending || createProgram.isSuccess || trainingDays.length === 0}
            onClick={() =>
              createProgram.mutate(
                {
                  templateId: selected.id,
                  restDays,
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
        </>
      )}
    </FlowScreen>
  )
}

/** Cùng khung với màn chọn: tiêu đề, các thẻ đề xuất, nút tự thiết kế lịch. */
function ProgramSkeleton() {
  return (
    <FlowScreen>
      <div role="status" aria-label="Đang tải">
        <Skeleton className="h-8 w-64" />
        <div className="mt-5 space-y-3">
          <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
          <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
        </div>
        <Skeleton className="mt-3 h-11 w-full" />
      </div>
    </FlowScreen>
  )
}

/** §5.1 — "Người dùng xem cấu trúc rồi xác nhận hoặc đổi." Cấu trúc phải xem được TRƯỚC khi chọn. */
function TemplateCard({
  template,
  rank,
  selected,
  onSelect,
}: {
  template: TemplateCandidate
  rank: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <label
      className={cn(
        "block cursor-pointer rounded-[var(--radius-lg)] p-4",
        selected
          ? "border border-[var(--color-accent)] bg-[var(--color-surface-2)]"
          : "border border-transparent bg-[var(--color-surface)]",
      )}
    >
      <input
        type="radio"
        name="template"
        className="sr-only"
        checked={selected}
        onChange={onSelect}
      />
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "text-meta font-semibold",
            selected ? "text-[var(--color-accent)]" : "text-[var(--color-text-muted)]",
          )}
        >
          {rank}
        </span>
        {selected && (
          <span className="rounded-full bg-[var(--color-accent)] px-2.5 py-0.5 text-2xs font-bold text-[var(--color-accent-fg)]">
            Đang chọn
          </span>
        )}
      </div>
      <div className="mt-2 text-lg leading-7 font-bold">{template.name}</div>
      {template.methodology && (
        <p className="mt-2 text-meta leading-relaxed text-[var(--color-text-muted)]">
          {template.methodology}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Tag selected={selected}>
          {template.sessionsMin === template.sessionsMax
            ? template.sessionsMin
            : `${template.sessionsMin}–${template.sessionsMax}`}{" "}
          buổi/tuần
        </Tag>
        <Tag selected={selected}>{template.days.length} buổi trong chu kỳ</Tag>
        <Tag selected={selected}>{equipmentLabel(template.requiredEquipment)}</Tag>
      </div>

      {selected && (
        <div className="mt-4 space-y-2 border-t border-[var(--color-border)] pt-4">
          {template.days.map((day) => (
            <div key={day.order}>
              <p className="text-meta font-semibold">Buổi {day.label}</p>
              <div className="mt-1 space-y-0.5 text-xs">
                {day.exercises.map((ex, i) => (
                  <div key={i} className="flex justify-between gap-3">
                    <span className="text-[var(--color-text-muted)]">{ex.name}</span>
                    <span className="num whitespace-nowrap">
                      {ex.sets}×{ex.repsMin}
                      {ex.repsMax > ex.repsMin ? `–${ex.repsMax}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </label>
  )
}

function equipmentLabel(required: string[]) {
  if (required.length === 0) return "Không dụng cụ"
  return EQUIPMENT_OPTIONS.filter((o) => required.includes(o.value))
    .map((o) => o.label)
    .join(", ")
}

function Tag({ selected, children }: { selected: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "num rounded-full px-2.5 py-1 text-2xs text-[var(--color-text-muted)]",
        selected ? "bg-[var(--color-surface)]" : "bg-[var(--color-surface-2)]",
      )}
    >
      {children}
    </span>
  )
}

function EmptyState({
  icon,
  tone,
  title,
  detail,
  action,
}: {
  icon: LucideIcon
  tone?: Tone
  title: string
  detail?: string
  action: { to: string; label: string }
}) {
  return (
    <StatusBlock icon={icon} tone={tone} title={title} detail={detail}>
      <Link to={action.to} className={buttonVariants()}>
        {action.label}
      </Link>
      {/* Lịch tự thiết kế không cần hồ sơ hay template: lối ra này luôn phải có. */}
      <Link to="/my-schedule" className={buttonVariants({ variant: "secondary" })}>
        Tự thiết kế lịch
      </Link>
    </StatusBlock>
  )
}
