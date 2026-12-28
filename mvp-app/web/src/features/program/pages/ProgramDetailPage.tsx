import { useState, type ReactNode } from "react"
import { Link, Navigate, useParams } from "react-router"
import { ChevronRight, Equal, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react"
import { BackLink } from "@/components/BackLink"
import { ExerciseImage } from "@/components/ExerciseImage"
import { HeroTag } from "@/components/HeroTag"
import { MuscleMap } from "@/components/MuscleMap"
import { buttonVariants } from "@/components/ui/button"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { FlowScreen } from "@/components/UserShell"
import { cn } from "@/lib/cn"
import { formatKg, formatNumber } from "@/lib/format"
import { primarySets, sessionLevels, topLabels } from "@/lib/muscleMap"
import { useCandidate, type CycleExerciseView } from "@/features/program/api/useCandidates"
import { ExerciseGuideByIdSheet } from "@/features/program/components/ExerciseGuideByIdSheet"
import { StickyAction } from "@/features/program/components/StickyAction"
import {
  cycleExercises,
  equipmentLabel,
  loadIncrements,
  restLabel,
  sessionsLabel,
} from "@/features/program/utils/programView"
import { formatTarget } from "@/features/schedule/utils/programDays"

/**
 * Màn chi tiết một chương trình (doc/mockup-chon-chuong-trinh, duyệt 12-28): hình cơ được tập, giới thiệu, bài của
 * từng buổi kèm ảnh, cách tăng tạ. Chương trình nhiều buổi thì thanh buổi cuộn ngang, màn không dài thêm. Mọi con số
 * lấy từ chương trình mẫu và bộ quy tắc tăng tạ của nó, màn không tự đặt.
 */
export function ProgramDetailPage() {
  const { slug = "" } = useParams()
  const { isLoading, template } = useCandidate(slug)
  const [dayIndex, setDayIndex] = useState(0)
  const [guide, setGuide] = useState<CycleExerciseView | null>(null)

  if (isLoading) return <DetailSkeleton />
  // Đường dẫn cũ hay chương trình vừa bị tắt: về danh sách, lỗi tải danh sách cũng hiện ở đó.
  if (!template) return <Navigate to="/program" replace />

  const all = cycleExercises(template)
  const increments = loadIncrements(template)
  const day = template.days[dayIndex] ?? template.days[0]

  return (
    <FlowScreen>
      <BackLink to="/program">Chương trình</BackLink>

      <section className="hero-glow -mx-5 mt-4 px-5 pt-5.5 pb-5 text-[var(--hero-fg)]">
        <div className="flex flex-wrap gap-1.5">
          <HeroTag>
            <span className="num">{sessionsLabel(template)}</span>
          </HeroTag>
          <HeroTag>{equipmentLabel(template.requiredEquipment)}</HeroTag>
        </div>
        <h1 className="mt-2 text-display-sm leading-[1.15] font-bold tracking-[-0.025em] text-balance">{template.name}</h1>
        <div className="num mt-2.5 text-xs text-[var(--hero-muted)]">Set trong {template.days.length} buổi</div>
        <div className="mt-4">
          <MuscleMap levels={sessionLevels(all)} palette="session" labels={topLabels(primarySets(all), 6)} height={180} />
        </div>
      </section>

      {template.methodology && (
        <>
          <SectionTitle>Giới thiệu</SectionTitle>
          <p className="text-sm leading-relaxed text-[var(--color-text-muted)]">{template.methodology}</p>
        </>
      )}

      <SectionTitle>Các buổi</SectionTitle>
      <div
        role="group"
        aria-label="Chọn buổi"
        className="flex gap-5 overflow-x-auto border-b border-[var(--color-border)] [scrollbar-width:none]"
      >
        {template.days.map((d, i) => (
          <button
            key={d.order}
            type="button"
            aria-pressed={i === dayIndex}
            onClick={() => setDayIndex(i)}
            className={cn(
              "-mb-px border-b-2 py-2.5 text-sm font-semibold whitespace-nowrap",
              SHEET_FOCUS,
              i === dayIndex
                ? "border-[var(--color-accent)] text-[var(--color-text)]"
                : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
            )}
          >
            {d.label}
          </button>
        ))}
      </div>
      <div aria-label={`Bài của buổi ${day.label}`} role="region">
        {day.exercises.map((ex, i) => (
          <ExerciseRow key={`${ex.slug}-${i}`} exercise={ex} onOpen={() => setGuide(ex)} />
        ))}
      </div>

      {/* Chương trình không có bài nào tự tăng tạ (tay không) thì không có gì để nói ở đây. */}
      {increments.length > 0 && (
        <>
          <SectionTitle>Tăng tạ thế nào</SectionTitle>
          <div className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-3.5 py-1">
            <Rule icon={TrendingUp} tone="up">
              Mọi set đủ số rep cao nhất <b className="font-semibold">→ buổi sau tăng tạ</b>, rep tính lại từ số thấp nhất
            </Rule>
            <Rule icon={Equal} tone="hold">
              Chưa đủ <b className="font-semibold">→ giữ mức cũ</b>
            </Rule>
            <Rule icon={TrendingDown} tone="down">
              Hụt rep từ <span className="num">{template.progression.missedSetsToDeload}</span> set trở lên,{" "}
              <span className="num">{template.progression.failStreakToDeload}</span> buổi liền, hoặc báo đau{" "}
              <b className="num font-semibold">→ giảm {formatNumber(template.progression.deloadPct)}%</b>
            </Rule>
          </div>
          <SectionTitle className="mt-4.5 mb-0.5">Mỗi lần tăng</SectionTitle>
          {increments.map((inc) => (
            <div key={inc.slug} className="flex justify-between gap-3 py-1.5 text-sm">
              <span className="text-[var(--color-text-muted)]">{inc.name}</span>
              <b className="num font-bold whitespace-nowrap text-[var(--color-success)]">+{formatKg(inc.incrementKg)}</b>
            </div>
          ))}
        </>
      )}

      <StickyAction>
        <Link to={`/program/${template.slug}/xep-lich`} className={buttonVariants({ className: "w-full" })}>
          Chọn chương trình này
        </Link>
      </StickyAction>

      {guide?.exerciseId && (
        <ExerciseGuideByIdSheet id={guide.exerciseId} name={guide.name} onClose={() => setGuide(null)} />
      )}
    </FlowScreen>
  )
}

function SectionTitle({ className, children }: { className?: string; children: ReactNode }) {
  return <h2 className={cn("section-title mt-7 mb-2.5", className)}>{children}</h2>
}

/** Bài chưa có trong thư viện bài thì không có hướng dẫn để mở: dòng không bấm được. */
function ExerciseRow({ exercise: ex, onOpen }: { exercise: CycleExerciseView; onOpen: () => void }) {
  const body = (
    <>
      <ExerciseImage slug={ex.slug} version={ex.imageVersion ?? undefined} alt="" variant="thumb" />
      <div className="min-w-0 flex-1">
        <div className="text-title font-semibold">{ex.name}</div>
        <div className="num mt-0.5 flex gap-3 text-meta text-[var(--color-text-muted)]">
          <span className="font-semibold text-[var(--color-text)]">
            {formatTarget({ targetSets: ex.sets, targetReps: ex.repsMin, targetRepsMax: ex.repsMax, targetLoadKg: null })}
          </span>
          <span>{restLabel(ex.restSec)}</span>
        </div>
      </div>
    </>
  )
  const row = "flex w-full items-center gap-3 border-t border-[var(--color-border)] py-3 text-left first:border-t-0"
  if (!ex.exerciseId) return <div className={row}>{body}</div>
  return (
    <button type="button" onClick={onOpen} className={cn(row, SHEET_FOCUS)}>
      {body}
      <ChevronRight className="size-4 flex-none text-[var(--color-text-muted)]" aria-hidden />
    </button>
  )
}

const RULE_TONES = {
  up: "bg-[var(--color-success-tint)] text-[var(--color-success)]",
  hold: "bg-[var(--color-surface-2)] text-[var(--color-text-muted)]",
  down: "bg-[var(--color-danger-tint)] text-[var(--color-danger)]",
}

function Rule({ icon: Icon, tone, children }: { icon: LucideIcon; tone: keyof typeof RULE_TONES; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-t border-[var(--color-border)] py-3 text-sm leading-snug first:border-t-0">
      <span className={cn("grid size-7 flex-none place-items-center rounded-full", RULE_TONES[tone])}>
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="pt-1">{children}</span>
    </div>
  )
}

/** Cùng khung với màn chi tiết: nút lùi, khối hình cơ tràn mép, tiêu đề mục, vài dòng bài. */
function DetailSkeleton() {
  return (
    <FlowScreen>
      <div role="status" aria-label="Đang tải">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="-mx-5 mt-5 h-[330px] rounded-none" />
        <Skeleton className="mt-7 h-3.5 w-20" />
        <Skeleton className="mt-3 h-14 w-full" />
        <Skeleton className="mt-7 h-3.5 w-20" />
        <div className="mt-3 space-y-3">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    </FlowScreen>
  )
}
