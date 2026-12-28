import { useState, type ReactNode } from "react"
import { Link } from "react-router"
import { ChevronDown, ChevronRight, CloudOff, ListX, UserRound, type LucideIcon } from "lucide-react"
import { ApiError } from "@/api/client"
import { BackLink } from "@/components/BackLink"
import { Tags } from "@/components/Tags"
import { buttonVariants } from "@/components/ui/button"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { FlowScreen } from "@/components/UserShell"
import { StatusBlock, type Tone } from "@/components/StatusViews"
import { cn } from "@/lib/cn"
import { useProfile } from "@/features/profile/api/useProfile"
import { useCandidates, type TemplateCandidate } from "@/features/program/api/useCandidates"
import { equipmentLabel, sessionsLabel } from "@/features/program/utils/programView"

/**
 * Màn chọn chương trình (doc/mockup-chon-chuong-trinh, duyệt 12-28): danh sách gọn, bấm một chương trình là mở màn
 * chi tiết, xem kỹ rồi mới xếp lịch. Chương trình đúng số buổi/tuần đã khai đứng thành nhóm riêng, cái đầu tiên hợp
 * nhất vì máy chủ đã xếp chương trình dùng nhiều dụng cụ của người dùng lên trước. Lệch số buổi gom vào "Số buổi khác".
 */
export function ProgramSelectionPage() {
  const candidates = useCandidates()
  const profile = useProfile()
  // null = chưa bấm: nhóm đúng số buổi ít thì mở sẵn, vd người có tạ đòn tập 6 buổi chỉ khớp bài tay không,
  // các chương trình tạ đòn nằm ở nhóm này. Nhiều thì gập lại cho danh sách đỡ dài.
  const [othersOpen, setOthersOpen] = useState<boolean | null>(null)

  if (candidates.isLoading || profile.isLoading) {
    return <ListSkeleton />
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

  const exact = candidates.data!.filter((c) => c.matchesSessions)
  const others = candidates.data!.filter((c) => !c.matchesSessions)
  const open = othersOpen ?? exact.length < 3

  return (
    <FlowScreen>
      <BackLink to="/schedule">Lịch</BackLink>
      <h1 className="mt-3 text-page leading-tight font-extrabold tracking-[-0.02em]">Chọn chương trình</h1>

      {exact.length > 0 && (
        <>
          <GroupLabel>
            Tập <span className="num">{profile.data?.sessionsPerWeek}</span> buổi/tuần
          </GroupLabel>
          <CardList templates={exact} best />
        </>
      )}

      {others.length > 0 &&
        (exact.length > 0 ? (
          <>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOthersOpen(!open)}
              className={cn(
                "mt-3.5 mb-0.5 flex h-11 w-full items-center gap-1.5 rounded-[var(--radius-sm)] text-meta font-semibold text-[var(--color-text-muted)]",
                SHEET_FOCUS,
              )}
            >
              Số buổi khác
              <span className="num inline-grid h-5 min-w-5 place-items-center rounded-full bg-[var(--color-surface-2)] px-1.5 text-2xs">
                {others.length}
              </span>
              <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} aria-hidden />
            </button>
            {open && <CardList templates={others} showSessions />}
          </>
        ) : (
          // Không chương trình nào đúng số buổi: nhóm lệch số buổi thành danh sách chính, cái gần nhất đứng đầu.
          <>
            <GroupLabel>Số buổi khác</GroupLabel>
            <CardList templates={others} best showSessions />
          </>
        ))}

      <Link
        to="/my-schedule"
        className={cn(
          "mt-3.5 flex h-11 items-center gap-0.5 self-center rounded-[var(--radius-sm)] px-2 text-meta font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text)]",
          SHEET_FOCUS,
        )}
      >
        Tự thiết kế lịch
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </FlowScreen>
  )
}

function GroupLabel({ children }: { children: ReactNode }) {
  return <h2 className="mt-5.5 mb-2.5 text-meta font-semibold text-[var(--color-text-muted)]">{children}</h2>
}

/** `best`: thẻ đầu mang nhãn "Hợp nhất". `showSessions`: nhóm lệch số buổi thì mỗi thẻ ghi số buổi của nó. */
function CardList({ templates, best, showSessions }: { templates: TemplateCandidate[]; best?: boolean; showSessions?: boolean }) {
  return (
    <div className="space-y-2">
      {templates.map((template, i) => (
        <Link
          key={template.id}
          to={`/program/${template.slug}`}
          className={cn(
            "flex items-center gap-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] py-3.5 pr-3 pl-4 hover:bg-[var(--color-surface-2)]",
            SHEET_FOCUS,
          )}
        >
          <div className="min-w-0 flex-1">
            {best && i === 0 && (
              <span className="mb-1.5 inline-block rounded-full bg-[var(--color-accent-tint)] px-2 py-0.5 text-2xs font-bold text-[var(--color-accent)]">
                Hợp nhất
              </span>
            )}
            <div className="text-title-lg leading-snug font-semibold">{template.name}</div>
            <Tags
              className="mt-2 text-2xs text-[var(--color-text-muted)]"
              items={[showSessions && sessionsLabel(template), equipmentLabel(template.requiredEquipment)]}
            />
          </div>
          <ChevronRight className="size-4.5 flex-none text-[var(--color-text-muted)]" aria-hidden />
        </Link>
      ))}
    </div>
  )
}

/** Cùng khung với màn danh sách: nút lùi, tiêu đề, tên nhóm, các thẻ. */
function ListSkeleton() {
  return (
    <FlowScreen>
      <div role="status" aria-label="Đang tải">
        <Skeleton className="h-4 w-14" />
        <Skeleton className="mt-4 h-8 w-56" />
        <Skeleton className="mt-6 h-3.5 w-28" />
        <div className="mt-3 space-y-2">
          <Skeleton className="h-[92px] rounded-[var(--radius-lg)]" />
          <Skeleton className="h-[72px] rounded-[var(--radius-lg)]" />
        </div>
      </div>
    </FlowScreen>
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
