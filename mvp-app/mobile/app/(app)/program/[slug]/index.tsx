import { useState, type ReactNode } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import { Redirect, useLocalSearchParams, useRouter } from "expo-router"
import { ChevronRight, Equal, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react-native"
import { cn } from "@/lib/cn"
import { formatKg, formatNumber } from "@/lib/format"
import { primarySets, sessionLevels, topLabels } from "@/lib/muscleMap"
import { cycleExercises, equipmentLabel, loadIncrements, restLabel, sessionsLabel } from "@/features/program/utils/programView"
import { formatTarget } from "@/features/schedule/utils/programDays"
import { BackLink } from "~/components/BackLink"
import { ExerciseImage } from "~/components/ExerciseImage"
import { HeroBlock, HeroTag } from "~/components/Hero"
import { MuscleMap } from "~/components/MuscleMap"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { useCandidate, type CycleExerciseView } from "~/features/program/api/useCandidates"
import { ExerciseGuideByIdSheet } from "~/features/program/components/ExerciseGuideByIdSheet"
import { useColors } from "~/lib/theme"
import type { Colors } from "~/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Màn chi tiết một chương trình (doc/mockup-chon-chuong-trinh, duyệt 12-28), bản mobile của ProgramDetailPage web:
 * hình cơ được tập, giới thiệu, bài của từng buổi kèm ảnh, cách tăng tạ. Chương trình nhiều buổi thì thanh buổi
 * cuộn ngang, màn không dài thêm. Mọi con số lấy từ chương trình mẫu và bộ quy tắc tăng tạ của nó, màn không tự đặt.
 */
export default function ProgramDetailScreen() {
  const router = useRouter()
  const { slug = "" } = useLocalSearchParams<{ slug: string }>()
  const { isLoading, template } = useCandidate(slug)
  const [dayIndex, setDayIndex] = useState(0)
  const [guide, setGuide] = useState<CycleExerciseView | null>(null)

  if (isLoading) return <DetailSkeleton />
  // Đường dẫn cũ hay chương trình vừa bị tắt: về danh sách, lỗi tải danh sách cũng hiện ở đó.
  if (!template) return <Redirect href="/program" />

  const all = cycleExercises(template)
  const increments = loadIncrements(template)
  const day = template.days[dayIndex] ?? template.days[0]

  return (
    <Screen
      footer={<Button onPress={() => router.push(`/program/${template.slug}/xep-lich`)}>Chọn chương trình này</Button>}
    >
      <BackLink label="Chương trình" fallback="/program" />

      <HeroBlock className="mt-4 pb-5 pt-5.5">
        <View className="flex-row flex-wrap gap-1.5">
          <HeroTag>{sessionsLabel(template)}</HeroTag>
          <HeroTag>{equipmentLabel(template.requiredEquipment)}</HeroTag>
        </View>
        <Text accessibilityRole="header" className="mt-2 text-[30px] font-bold leading-[35px] tracking-[-0.75px] text-hero-fg">
          {template.name}
        </Text>
        <Text className="mt-2.5 text-xs text-hero-muted" style={NUM}>
          Set trong {template.days.length} buổi
        </Text>
        <View className="mt-4">
          <MuscleMap levels={sessionLevels(all)} palette="session" labels={topLabels(primarySets(all), 6)} height={180} />
        </View>
      </HeroBlock>

      {template.methodology && (
        <>
          <SectionTitle>Giới thiệu</SectionTitle>
          <Text className="text-sm leading-[22px] text-text-muted">{template.methodology}</Text>
        </>
      )}

      <SectionTitle>Các buổi</SectionTitle>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel="Chọn buổi"
        className="border-b border-border"
        contentContainerClassName="gap-5"
      >
        {template.days.map((d, i) => {
          const on = i === dayIndex
          return (
            <Pressable
              key={d.order}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setDayIndex(i)}
              className={cn("-mb-px border-b-2 py-2.5", on ? "border-accent" : "border-transparent")}
            >
              <Text className={cn("text-sm font-semibold", on ? "text-text" : "text-text-muted")}>{d.label}</Text>
            </Pressable>
          )
        })}
      </ScrollView>
      <View accessibilityLabel={`Bài của buổi ${day.label}`}>
        {day.exercises.map((ex, i) => (
          <ExerciseRow key={`${ex.slug}-${i}`} exercise={ex} first={i === 0} onOpen={() => setGuide(ex)} />
        ))}
      </View>

      {/* Chương trình không có bài nào tự tăng tạ (tay không) thì không có gì để nói ở đây. */}
      {increments.length > 0 && (
        <>
          <SectionTitle>Tăng tạ thế nào</SectionTitle>
          <View className="rounded-lg bg-surface px-3.5 py-1">
            <Rule icon={TrendingUp} tone="up" first>
              Mọi set đủ số rep cao nhất <Text className="font-semibold">→ buổi sau tăng tạ</Text>, rep tính lại
              từ số thấp nhất
            </Rule>
            <Rule icon={Equal} tone="hold">
              Chưa đủ <Text className="font-semibold">→ giữ mức cũ</Text>
            </Rule>
            <Rule icon={TrendingDown} tone="down">
              Hụt rep từ <Text style={NUM}>{template.progression.missedSetsToDeload}</Text> set trở lên,{" "}
              <Text style={NUM}>{template.progression.failStreakToDeload}</Text> buổi liền, hoặc báo đau{" "}
              <Text className="font-semibold" style={NUM}>
                → giảm {formatNumber(template.progression.deloadPct)}%
              </Text>
            </Rule>
          </View>
          <SectionTitle className="mb-0.5 mt-4.5">Mỗi lần tăng</SectionTitle>
          {increments.map((inc) => (
            <View key={inc.slug} className="flex-row justify-between gap-3 py-1.5">
              <Text className="flex-1 text-sm text-text-muted">{inc.name}</Text>
              <Text className="text-sm font-bold text-success" style={NUM}>
                +{formatKg(inc.incrementKg)}
              </Text>
            </View>
          ))}
        </>
      )}

      {guide?.exerciseId && (
        <ExerciseGuideByIdSheet id={guide.exerciseId} name={guide.name} onClose={() => setGuide(null)} />
      )}
    </Screen>
  )
}

function SectionTitle({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <Text accessibilityRole="header" className={cn("mb-2.5 mt-7 text-[13px] font-semibold text-text-muted", className)}>
      {children}
    </Text>
  )
}

/** Bài chưa có trong thư viện bài thì không có hướng dẫn để mở: dòng không bấm được. */
function ExerciseRow({ exercise: ex, first, onOpen }: { exercise: CycleExerciseView; first: boolean; onOpen: () => void }) {
  const colors = useColors()
  const body = (
    <>
      <ExerciseImage slug={ex.slug} version={ex.imageVersion ?? undefined} alt="" variant="thumb" />
      <View className="flex-1">
        <Text className="text-[15px] font-semibold text-text">{ex.name}</Text>
        <View className="mt-0.5 flex-row gap-3">
          <Text className="text-[13px] font-semibold text-text" style={NUM}>
            {formatTarget({ targetSets: ex.sets, targetReps: ex.repsMin, targetRepsMax: ex.repsMax, targetLoadKg: null })}
          </Text>
          <Text className="text-[13px] text-text-muted" style={NUM}>
            {restLabel(ex.restSec)}
          </Text>
        </View>
      </View>
    </>
  )
  const row = cn("flex-row items-center gap-3 py-3", !first && "border-t border-border")
  if (!ex.exerciseId) return <View className={row}>{body}</View>
  return (
    <Pressable accessibilityRole="button" onPress={onOpen} className={row}>
      {body}
      <ChevronRight size={16} color={colors["text-muted"]} />
    </Pressable>
  )
}

const RULE_TONES = {
  up: { box: "bg-success-tint", color: "success" },
  hold: { box: "bg-surface-2", color: "text-muted" },
  down: { box: "bg-danger-tint", color: "danger" },
} satisfies Record<string, { box: string; color: keyof Colors }>

function Rule({
  icon: Icon,
  tone,
  first,
  children,
}: {
  icon: LucideIcon
  tone: keyof typeof RULE_TONES
  first?: boolean
  children: ReactNode
}) {
  const colors = useColors()
  return (
    <View className={cn("flex-row items-start gap-3 py-3", !first && "border-t border-border")}>
      <View className={cn("size-7 items-center justify-center rounded-full", RULE_TONES[tone].box)}>
        <Icon size={14} color={colors[RULE_TONES[tone].color]} />
      </View>
      <Text className="flex-1 pt-1 text-sm leading-5 text-text">{children}</Text>
    </View>
  )
}

/** Cùng khung với màn chi tiết: nút lùi, khối hình cơ tràn mép, tiêu đề mục, vài dòng bài. */
function DetailSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="-mx-5 mt-5 h-[330px] rounded-none" />
        <Skeleton className="mt-7 h-3.5 w-20" />
        <Skeleton className="mt-3 h-14" />
        <Skeleton className="mt-7 h-3.5 w-20" />
        <View className="mt-3 gap-3">
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
        </View>
      </View>
    </Screen>
  )
}
