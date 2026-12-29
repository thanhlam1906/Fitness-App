import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { ChevronDown, ChevronRight, CloudOff, ListX, UserRound, type LucideIcon } from "lucide-react-native"
import { equipmentLabel, sessionsLabel } from "@/features/program/utils/programView"
import { ApiError } from "~/api/client"
import { BackLink } from "~/components/BackLink"
import { Screen } from "~/components/Screen"
import { Tags } from "~/components/Tags"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { StatusBlock, type Tone } from "~/components/StatusViews"
import { useCandidates, type TemplateCandidate } from "~/features/program/api/useCandidates"
import { useProfile } from "~/features/profile/api/useProfile"
import { useColors } from "~/lib/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Màn chọn chương trình (doc/mockup-chon-chuong-trinh, duyệt 12-28), bản mobile của ProgramSelectionPage web: danh
 * sách gọn, bấm một chương trình là mở màn chi tiết, xem kỹ rồi mới xếp lịch. Chương trình đúng số buổi/tuần đã khai
 * đứng thành nhóm riêng, cái đầu tiên hợp nhất vì máy chủ đã xếp chương trình dùng nhiều dụng cụ của người dùng lên
 * trước. Lệch số buổi gom vào "Số buổi khác".
 */
export default function ProgramScreen() {
  const colors = useColors()
  const router = useRouter()
  const candidates = useCandidates()
  const profile = useProfile()
  // null = chưa bấm: nhóm đúng số buổi ít thì mở sẵn, vd người có tạ đòn tập 6 buổi chỉ khớp bài tay không,
  // các chương trình tạ đòn nằm ở nhóm này. Nhiều thì gập lại cho danh sách đỡ dài.
  const [othersOpen, setOthersOpen] = useState<boolean | null>(null)

  if (candidates.isLoading || profile.isLoading) return <ListSkeleton />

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
    <Screen>
      <BackLink label="Lịch" fallback="/schedule" />
      <Text accessibilityRole="header" className="mt-3 text-[28px] font-extrabold leading-[34px] tracking-[-0.5px] text-text">
        Chọn chương trình
      </Text>

      {exact.length > 0 && (
        <>
          <GroupLabel>
            Tập <Text style={NUM}>{profile.data?.sessionsPerWeek}</Text> buổi/tuần
          </GroupLabel>
          <CardList templates={exact} best />
        </>
      )}

      {others.length > 0 &&
        (exact.length > 0 ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => setOthersOpen(!open)}
              className="mb-0.5 mt-3.5 h-11 flex-row items-center gap-1.5"
            >
              <Text className="text-[13px] font-semibold text-text-muted">Số buổi khác</Text>
              <View className="h-5 min-w-5 items-center justify-center rounded-full bg-surface-2 px-1.5">
                <Text className="text-[11px] text-text-muted" style={NUM}>
                  {others.length}
                </Text>
              </View>
              <View className="ml-auto" style={open ? { transform: [{ rotate: "180deg" }] } : undefined}>
                <ChevronDown size={16} color={colors["text-muted"]} />
              </View>
            </Pressable>
            {open && <CardList templates={others} showSessions />}
          </>
        ) : (
          // Không chương trình nào đúng số buổi: nhóm lệch số buổi thành danh sách chính, cái gần nhất đứng đầu.
          <>
            <GroupLabel>Số buổi khác</GroupLabel>
            <CardList templates={others} best showSessions />
          </>
        ))}

      <Pressable
        accessibilityRole="link"
        onPress={() => router.push("/my-schedule")}
        className="mt-3.5 h-11 flex-row items-center gap-0.5 self-center px-2"
      >
        <Text className="text-[13px] font-semibold text-text-muted">Tự thiết kế lịch</Text>
        <ChevronRight size={16} color={colors["text-muted"]} />
      </Pressable>
    </Screen>
  )
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" className="mb-2.5 mt-5.5 text-[13px] font-semibold text-text-muted">
      {children}
    </Text>
  )
}

/** `best`: thẻ đầu mang nhãn "Hợp nhất". `showSessions`: nhóm lệch số buổi thì mỗi thẻ ghi số buổi của nó. */
function CardList({ templates, best, showSessions }: { templates: TemplateCandidate[]; best?: boolean; showSessions?: boolean }) {
  const colors = useColors()
  const router = useRouter()
  return (
    <View className="gap-2">
      {templates.map((template, i) => (
        <Pressable
          key={template.id}
          accessibilityRole="link"
          onPress={() => router.push(`/program/${template.slug}`)}
          className="flex-row items-center gap-3 rounded-lg bg-surface py-3.5 pl-4 pr-3 active:bg-surface-2"
        >
          <View className="flex-1">
            {best && i === 0 && (
              <View className="mb-1.5 self-start rounded-full bg-accent-tint px-2 py-0.5">
                <Text className="text-[11px] font-bold text-accent">Hợp nhất</Text>
              </View>
            )}
            <Text className="text-[17px] font-semibold leading-[22px] text-text">{template.name}</Text>
            <Tags className="mt-2" items={[showSessions && sessionsLabel(template), equipmentLabel(template.requiredEquipment)]} />
          </View>
          <ChevronRight size={18} color={colors["text-muted"]} />
        </Pressable>
      ))}
    </View>
  )
}

/** Cùng khung với màn danh sách: nút lùi, tiêu đề, tên nhóm, các thẻ. */
function ListSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải">
        <Skeleton className="h-4 w-14" />
        <Skeleton className="mt-4 h-8 w-56" />
        <Skeleton className="mt-6 h-3.5 w-28" />
        <View className="mt-3 gap-2">
          <Skeleton className="h-[92px] rounded-lg" />
          <Skeleton className="h-[72px] rounded-lg" />
        </View>
      </View>
    </Screen>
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
  const router = useRouter()
  return (
    <Screen>
      <StatusBlock icon={icon} tone={tone} title={title} detail={detail}>
        <Button onPress={() => router.push(action.to)}>{action.label}</Button>
        {/* Lịch tự thiết kế không cần hồ sơ hay template: lối ra này luôn phải có. */}
        <Button variant="secondary" onPress={() => router.push("/my-schedule")}>
          Tự thiết kế lịch
        </Button>
      </StatusBlock>
    </Screen>
  )
}
