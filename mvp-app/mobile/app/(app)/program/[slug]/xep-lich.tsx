import { useState, type ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { Redirect, useLocalSearchParams } from "expo-router"
import { cn } from "@/lib/cn"
import { defaultTrainingDays, WEEKDAYS } from "@/features/program/types/schema"
import { isoDay, START_OFFSETS, startLabel } from "~/lib/dates"
import { cleanDecimal, parseDecimal } from "~/lib/number"
import { BackLink } from "~/components/BackLink"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"
import { Input } from "~/components/ui/Input"
import { PickerField } from "~/components/ui/Picker"
import { Skeleton } from "~/components/ui/Skeleton"
import { IconText } from "~/components/StatusViews"
import { loadableExercises, useCandidate } from "~/features/program/api/useCandidates"
import { useCreateProgram } from "~/features/program/api/useCreateProgram"
import { useProfile } from "~/features/profile/api/useProfile"
import { useOpenFirstWorkout } from "~/features/schedule/api/useSchedule"

const ALL_DAYS = WEEKDAYS.map((d) => d.value)
const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Bước xếp lịch sau khi chọn chương trình (doc/mockup-chon-chuong-trinh, duyệt 12-28), bản mobile của ProgramStartPage
 * web: ngày tập, ngày bắt đầu, mức tạ khởi điểm. Hỏi "ngày TẬP" chứ không hỏi ngày nghỉ vì người dùng nghĩ theo ngày
 * mình đi tập; API nhận restDays nên đảo lại khi gửi. Mức tạ khởi điểm (A7) hỏi ở đây vì phải chọn chương trình rồi
 * mới biết bài nào cần tạ.
 */
export default function ProgramStartScreen() {
  const { slug = "" } = useLocalSearchParams<{ slug: string }>()
  const { isLoading, template } = useCandidate(slug)
  const profile = useProfile()
  const createProgram = useCreateProgram()
  const openFirstWorkout = useOpenFirstWorkout()
  // null = chưa đụng tới: lấy số buổi đã khai, giãn đều trong tuần.
  const [picked, setPicked] = useState<number[] | null>(null)
  const [startOffset, setStartOffset] = useState(0)
  const [loads, setLoads] = useState<Record<string, string>>({})

  if (isLoading || profile.isLoading) return <StartSkeleton />
  if (!template) return <Redirect href="/program" />

  const trainingDays = picked ?? defaultTrainingDays(template, profile.data?.sessionsPerWeek)
  const loadable = loadableExercises(template)

  function create() {
    createProgram.mutate(
      {
        templateId: template!.id,
        restDays: ALL_DAYS.filter((d) => !trainingDays.includes(d)),
        startDate: isoDay(startOffset),
        startingLoadsBySlug: Object.fromEntries(
          Object.entries(loads)
            .map(([s, value]) => [s, parseDecimal(value)] as const)
            // Ô trống (hay chỉ có dấu phẩy) là "chưa biết tải", không phải 0kg — như web bỏ ô rỗng.
            .filter(([, kg]) => !Number.isNaN(kg)),
        ),
      },
      // Không còn màn "Xong": vào thẳng Lịch ở buổi đầu tiên.
      { onSuccess: openFirstWorkout },
    )
  }

  return (
    <Screen
      footer={
        <Button
          // Còn khoá sau khi tạo xong: lúc đang lấy lịch mới để chuyển trang, bấm lần nữa sẽ tạo
          // chương trình thứ hai và dừng chương trình vừa tạo.
          disabled={createProgram.isPending || createProgram.isSuccess || trainingDays.length === 0}
          onPress={create}
        >
          {createProgram.isPending ? "Đang tạo…" : "Bắt đầu chương trình"}
        </Button>
      }
    >
      <BackLink label={template.name} fallback={`/program/${template.slug}`} />
      <Text accessibilityRole="header" className="mt-3 text-[28px] font-extrabold leading-[34px] tracking-[-0.5px] text-text">
        Xếp lịch tập
      </Text>

      <SectionTitle>
        <Text className="text-[13px] font-semibold text-text-muted">Ngày tập trong tuần</Text>
        <Text className="text-[13px] font-bold text-text" style={NUM}>
          {trainingDays.length} buổi
        </Text>
      </SectionTitle>
      <View className="flex-row gap-1.5">
        {WEEKDAYS.map((d) => {
          const on = trainingDays.includes(d.value)
          return (
            <Pressable
              key={d.value}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => setPicked(on ? trainingDays.filter((v) => v !== d.value) : [...trainingDays, d.value])}
              className={cn("h-11 flex-1 items-center justify-center rounded-md", on ? "bg-accent" : "bg-surface")}
            >
              <Text className={cn("text-[13px]", on ? "font-bold text-accent-fg" : "text-text-muted")}>{d.label}</Text>
            </Pressable>
          )
        })}
      </View>
      {trainingDays.length === 0 && (
        <IconText small className="mt-2">
          Chọn ít nhất một ngày tập.
        </IconText>
      )}

      {/* Khác web: chọn trong 4 tuần tới bằng bánh xe thay cho ô lịch của trình duyệt. */}
      <SectionTitle>
        <Text className="text-[13px] font-semibold text-text-muted">Ngày bắt đầu</Text>
      </SectionTitle>
      <PickerField
        title="Ngày bắt đầu"
        columns={[START_OFFSETS]}
        value={[startOffset]}
        start={[0]}
        display={startLabel(startOffset)}
        formatValue={startLabel}
        onChange={([offset]) => setStartOffset(offset)}
      />

      {/* Chương trình tay không không có bài nào cần tạ: bỏ cả mục, không để tiêu đề trơ. */}
      {loadable.length > 0 && (
        <>
          {/* Khác web: tên mục nói luôn cần nhập mức nào, không có câu giải thích bên dưới (người dùng chốt 12-25). */}
          <SectionTitle>
            <Text className="text-[13px] font-semibold text-text-muted">Mức tạ nâng thoải mái (tuỳ chọn)</Text>
          </SectionTitle>
          <View className="rounded-lg bg-surface px-3.5">
            {loadable.map((exercise, i) => (
              <View key={exercise.slug} className={cn("flex-row items-center gap-3 py-2.5", i > 0 && "border-t border-border")}>
                <Text className="flex-1 text-[15px] font-medium text-text">{exercise.name}</Text>
                <View className="w-24">
                  <Input
                    accessibilityLabel={`Mức tạ ${exercise.name}`}
                    keyboardType="decimal-pad"
                    className="h-10 bg-bg pr-9 text-right font-semibold"
                    style={NUM}
                    value={loads[exercise.slug] ?? ""}
                    onChangeText={(text) => setLoads((prev) => ({ ...prev, [exercise.slug]: cleanDecimal(text) }))}
                  />
                  <Text pointerEvents="none" className="absolute bottom-0 right-3 top-0 text-[13px] leading-10 text-text-muted">
                    kg
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </>
      )}

      {createProgram.isError && (
        <IconText className="mt-3">Tạo chương trình thất bại: {createProgram.error.message}</IconText>
      )}
    </Screen>
  )
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <View accessibilityRole="header" className="mb-2.5 mt-7 flex-row items-baseline justify-between">
      {children}
    </View>
  )
}

/** Cùng khung với màn xếp lịch: nút lùi, tiêu đề, hàng ngày trong tuần, ô ngày bắt đầu. */
function StartSkeleton() {
  return (
    <Screen>
      <View accessible accessibilityLabel="Đang tải">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-4 h-8 w-44" />
        <Skeleton className="mt-8 h-3.5 w-32" />
        <Skeleton className="mt-3 h-11" />
        <Skeleton className="mt-8 h-3.5 w-24" />
        <Skeleton className="mt-3 h-12" />
      </View>
    </Screen>
  )
}
