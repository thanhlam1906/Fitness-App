import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { ChevronDown, ChevronRight, CloudOff, ListX, UserRound, type LucideIcon } from "lucide-react-native"
import { cn } from "@/lib/cn"
import { EQUIPMENT_OPTIONS } from "@/features/profile/types"
import { defaultTrainingDays, WEEKDAYS } from "@/features/program/types/schema"
import { ApiError } from "~/api/client"
import { isoDay, START_OFFSETS, startLabel } from "~/lib/dates"
import { cleanDecimal, parseDecimal } from "~/lib/number"
import { SectionTitle } from "~/components/SectionTitle"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"
import { Input } from "~/components/ui/Input"
import { Label } from "~/components/ui/Label"
import { PickerField } from "~/components/ui/Picker"
import { Skeleton } from "~/components/ui/Skeleton"
import { IconText, StatusBlock, type Tone } from "~/components/StatusViews"
import { loadableExercises, useCandidates, type TemplateCandidate } from "~/features/program/api/useCandidates"
import { useCreateProgram } from "~/features/program/api/useCreateProgram"
import { fitFor } from "~/features/program/utils/fitFor"
import { useProfile } from "~/features/profile/api/useProfile"
import { useOpenFirstWorkout } from "~/features/schedule/api/useSchedule"
import { colors } from "~/theme"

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
 * Màn 3 concept-frontend-v1.md — bản mobile của ProgramSelectionPage web: đề xuất template, XEM
 * CẤU TRÚC TUẦN rồi xác nhận, chọn ngày tập (API nhận restDays, đảo lại khi gửi), ngày bắt đầu
 * và mức tạ khởi điểm (A7: chỉ biết bài cần tạ sau khi chọn template).
 */
export default function ProgramScreen() {
  const router = useRouter()
  const candidates = useCandidates()
  const createProgram = useCreateProgram()
  const openFirstWorkout = useOpenFirstWorkout()
  const profile = useProfile()

  const [templateId, setTemplateId] = useState("")
  // Đặt lại mỗi lần chọn template, theo số buổi đã khai (defaultTrainingDays).
  const [trainingDays, setTrainingDays] = useState<number[]>([])
  const [startOffset, setStartOffset] = useState(0)
  const [loads, setLoads] = useState<Record<string, string>>({})
  const [showOthers, setShowOthers] = useState<boolean | null>(null)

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
  // Nhóm đúng số buổi ít thì mở sẵn: vd người có tạ đòn tập 6 buổi chỉ khớp bài tay không, các
  // template tạ đòn nằm ở đây. Nhiều thì gập lại cho danh sách đỡ dài.
  const othersOpen = showOthers ?? exact.length < 3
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

  function create() {
    if (!selected) return
    createProgram.mutate(
      {
        templateId: selected.id,
        restDays,
        startDate: isoDay(startOffset),
        startingLoadsBySlug: Object.fromEntries(
          Object.entries(loads)
            .map(([slug, value]) => [slug, parseDecimal(value)] as const)
            // Ô trống (hay chỉ có dấu phẩy) là "chưa biết tải", không phải 0kg — như web bỏ ô rỗng.
            .filter(([, kg]) => !Number.isNaN(kg)),
        ),
      },
      // Không còn màn "Xong": vào thẳng Lịch ở buổi đầu tiên.
      { onSuccess: openFirstWorkout },
    )
  }

  return (
    <Screen>
      <Text
        className="text-[28px] font-extrabold leading-[35px] tracking-[-0.5px] text-text"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {exact.length > 0 ? `${exact.length} chương trình phù hợp` : "Chọn chương trình"}
      </Text>

      <View className="mt-5 gap-3">{main.map((template, i) => card(template, ORDINALS[i] ?? `Phương án ${i + 1}`))}</View>

      {exact.length > 0 && others.length > 0 && (
        <View className="mt-5">
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: othersOpen }}
            onPress={() => setShowOthers(!othersOpen)}
            className="flex-row items-center gap-1"
          >
            {othersOpen ? (
              <ChevronDown size={14} color={colors["text-muted"]} />
            ) : (
              <ChevronRight size={14} color={colors["text-muted"]} />
            )}
            <SectionTitle>Số buổi khác</SectionTitle>
            <View className="min-w-5 items-center rounded-full bg-surface-2 px-1">
              <Text className="text-[11px] text-text" style={{ fontVariant: ["tabular-nums"] }}>
                {others.length}
              </Text>
            </View>
          </Pressable>
          {/* Không nhãn hạng: tiêu đề nhóm đã nói các chương trình này khác số buổi. */}
          {othersOpen && <View className="mt-3 gap-3">{others.map((template) => card(template, ""))}</View>}
        </View>
      )}

      <Button variant="secondary" className="mt-3 w-full" onPress={() => router.push("/my-schedule")}>
        Tự thiết kế lịch
      </Button>

      {selected && (
        <>
          <SectionTitle className="mt-6">Ngày tập trong tuần</SectionTitle>
          <View className="mt-2.5 flex-row gap-1.5">
            {WEEKDAYS.map((d) => {
              const on = trainingDays.includes(d.value)
              return (
                <Pressable
                  key={d.value}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() =>
                    setTrainingDays((prev) => (on ? prev.filter((v) => v !== d.value) : [...prev, d.value]))
                  }
                  className={cn("flex-1 items-center rounded-lg py-3", on ? "bg-accent" : "bg-surface")}
                >
                  <Text className={cn("text-[13px]", on ? "font-bold text-accent-fg" : "text-text-muted")}>
                    {d.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
          {trainingDays.length === 0 && (
            <IconText small className="mt-2">
              Chọn ít nhất một ngày tập.
            </IconText>
          )}

          <View className="mt-5 gap-1.5">
            <Label>Ngày bắt đầu</Label>
            <PickerField
              title="Ngày bắt đầu"
              columns={[START_OFFSETS]}
              value={[startOffset]}
              start={[0]}
              display={startLabel(startOffset)}
              formatValue={startLabel}
              onChange={([offset]) => setStartOffset(offset)}
            />
          </View>

          {/* Template tay không không có bài nào cần tạ: bỏ cả mục, không để tiêu đề trơ. */}
          {loadable.length > 0 && (
            <>
              {/* Khác web: tên mục nói luôn cần nhập mức nào, không có câu giải thích bên dưới. */}
              <SectionTitle className="mt-6">Mức tạ nâng thoải mái (tuỳ chọn)</SectionTitle>
              <View className="mt-3 gap-3">
                {loadable.map((exercise) => (
                  <View key={exercise.slug} className="flex-row items-center gap-3">
                    <Text className="flex-1 text-[15px] text-text">{exercise.name}</Text>
                    <Input
                      accessibilityLabel={`Mức tạ ${exercise.name}`}
                      keyboardType="decimal-pad"
                      placeholder="kg"
                      className="w-28"
                      style={{ fontVariant: ["tabular-nums"] }}
                      value={loads[exercise.slug] ?? ""}
                      onChangeText={(text) => setLoads((prev) => ({ ...prev, [exercise.slug]: cleanDecimal(text) }))}
                    />
                  </View>
                ))}
              </View>
            </>
          )}

          {createProgram.isError && (
            <IconText className="mt-3">Tạo chương trình thất bại: {createProgram.error.message}</IconText>
          )}

          <Button
            className="mt-6 w-full"
            // Còn khoá sau khi tạo xong: lúc đang lấy lịch mới để chuyển trang, bấm lần nữa sẽ tạo
            // chương trình thứ hai và dừng chương trình vừa tạo.
            disabled={createProgram.isPending || createProgram.isSuccess || trainingDays.length === 0}
            onPress={create}
          >
            {createProgram.isPending ? "Đang tạo…" : "Bắt đầu chương trình"}
          </Button>
        </>
      )}
    </Screen>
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
  const fit = fitFor(template.methodology)
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      className={cn(
        "rounded-lg border p-4",
        selected ? "border-accent bg-surface-2" : "border-transparent bg-surface",
      )}
    >
      <View className="flex-row items-center justify-between">
        <Text
          className={cn(
            "text-[13px] font-semibold",
            selected ? "text-accent" : "text-text-muted",
          )}
        >
          {rank}
        </Text>
        {selected && (
          <View className="rounded-full bg-accent px-2.5 py-0.5">
            <Text className="text-[11px] font-bold text-accent-fg">Đang chọn</Text>
          </View>
        )}
      </View>
      <Text className="mt-2 text-[19px] font-bold text-text">{template.name}</Text>
      {fit && <Text className="mt-2 text-[13px] leading-5 text-text-muted">{fit}</Text>}
      <View className="mt-3 flex-row flex-wrap gap-1.5">
        <Tag selected={selected}>
          {template.sessionsMin === template.sessionsMax
            ? template.sessionsMin
            : `${template.sessionsMin}–${template.sessionsMax}`}{" "}
          buổi/tuần
        </Tag>
        <Tag selected={selected}>{equipmentLabel(template.requiredEquipment)}</Tag>
      </View>

      {selected && (
        <View className="mt-4 gap-2 border-t border-border pt-4">
          {template.days.map((day) => (
            <View key={day.order}>
              <Text className="text-[13px] font-semibold text-text">Buổi {day.label}</Text>
              <View className="mt-1 gap-0.5">
                {day.exercises.map((ex, i) => (
                  <View key={i} className="flex-row justify-between gap-3">
                    <Text className="flex-1 text-xs text-text-muted">{ex.name}</Text>
                    <Text className="text-xs text-text" style={{ fontVariant: ["tabular-nums"] }}>
                      {ex.sets}×{ex.repsMin}
                      {ex.repsMax > ex.repsMin ? `–${ex.repsMax}` : ""}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}
    </Pressable>
  )
}

function equipmentLabel(required: string[]) {
  if (required.length === 0) return "Không dụng cụ"
  return EQUIPMENT_OPTIONS.filter((o) => required.includes(o.value))
    .map((o) => o.label)
    .join(", ")
}

function Tag({ selected, children }: { selected: boolean; children: ReactNode }) {
  return (
    <View className={cn("rounded-full px-2.5 py-1", selected ? "bg-surface" : "bg-surface-2")}>
      <Text className="text-[11px] text-text-muted" style={{ fontVariant: ["tabular-nums"] }}>
        {children}
      </Text>
    </View>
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

/** Cùng khung với màn chọn: tiêu đề, các thẻ đề xuất, nút tự thiết kế lịch. */
function ProgramSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải">
        <Skeleton className="h-8 w-64" />
        <View className="mt-5 gap-3">
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-40 rounded-lg" />
        </View>
        <Skeleton className="mt-3 h-11" />
      </View>
    </Screen>
  )
}
