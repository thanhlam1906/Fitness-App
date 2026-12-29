import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { Check, ChevronDown, ChevronUp, TriangleAlert } from "lucide-react-native"
import type { MealPlan, MealPlanDay, MealPlanLine } from "@/features/assistant/types"
import { MEALS } from "@/features/nutrition/types"
import { WEEKDAY_LABELS, dayTitle, parseIso, toIso } from "@/features/schedule/utils/weeks"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { IconText } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { useApplyMealPlan } from "~/features/assistant/api/useFoodPhoto"
import { useColors } from "~/lib/theme"

const FRAME = "mt-2.5 rounded-lg border border-border bg-surface px-3.5 pb-3.5 pt-3"
const NUM = { fontVariant: ["tabular-nums" as const] }

function dayMonth(iso: string): string {
  const d = parseIso(iso)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

function dayLabel(iso: string): string {
  return `${WEEKDAY_LABELS[(parseIso(iso).getDay() + 6) % 7]} ${dayMonth(iso)}`
}

function title(plan: MealPlan): string {
  if (plan.from !== plan.to) return `Thực đơn ${dayMonth(plan.from)} tới ${dayMonth(plan.to)}`
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  if (plan.from === toIso(new Date())) return "Thực đơn hôm nay"
  if (plan.from === toIso(tomorrow)) return "Thực đơn ngày mai"
  return `Thực đơn ${dayTitle(plan.from)}`
}

/**
 * Bản mobile của MealPlanCard web (mockup doc/mockup-dinh-duong màn 4, 5, 6). Chỉ khi bấm đồng ý mới ghi vào thực đơn.
 * Khác web: "Xem thực đơn" chuyển tab bằng router.push kèm ngày, không phải link.
 */
export function MealPlanCard({ plan, messageId, threadId }: { plan: MealPlan; messageId: string; threadId: string }) {
  const colors = useColors()
  const router = useRouter()
  // Thẻ một ngày đang chờ thì mở sẵn; đã thêm hay đã cũ thì gập (mockup màn 5, 6). CardView đặt key theo trạng thái
  // nên bấm đồng ý xong thẻ dựng lại và gập.
  const [open, setOpen] = useState<string | null>(
    plan.status === "PROPOSED" && plan.days.length === 1 ? plan.days[0].date : null,
  )
  const apply = useApplyMealPlan(threadId)
  const updates = plan.days.some((d) => d.removed.length > 0)

  return (
    <View className={FRAME}>
      <Text className="font-extrabold text-text">{title(plan)}</Text>
      <View className="mt-1.5">
        {plan.days.map((d) => {
          const expanded = open === d.date
          const Chevron = expanded ? ChevronUp : ChevronDown
          return (
            <View key={d.date} className="border-t border-border">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                accessibilityLabel={`${dayLabel(d.date)}, ${formatNumber(d.total.kcal)} trên ${formatNumber(d.target.kcal)} calo`}
                onPress={() => setOpen(expanded ? null : d.date)}
                className="h-11 flex-row items-center gap-2"
              >
                <Text className="w-20 text-sm font-semibold text-text" style={NUM}>
                  {dayLabel(d.date)}
                </Text>
                <Text className="flex-1 text-right text-sm text-text" style={NUM}>
                  {formatNumber(d.total.kcal)}{" "}
                  <Text className="text-xs text-text-muted">/ {formatNumber(d.target.kcal)} calo</Text>
                </Text>
                <Chevron color={colors["text-muted"]} size={16} />
              </Pressable>
              {expanded && <DayDetail day={d} />}
            </View>
          )
        })}
      </View>
      {plan.allergyNote && (
        <IconText icon={TriangleAlert} tone="muted" small className="mt-2.5">
          Bạn có ghi dị ứng, nhớ xem lại thành phần món.
        </IconText>
      )}
      {plan.status === "APPLIED" ? (
        <View className="mt-2.5 flex-row items-center gap-2 rounded-[10px] bg-accent-tint px-2.5 py-2">
          <Check color={colors.accent} size={14} strokeWidth={3} />
          <Text className="text-[13px] font-semibold text-accent">Đã thêm vào thực đơn</Text>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.push({ pathname: "/meals", params: { date: plan.from } })}
            hitSlop={8}
            className="ml-auto"
          >
            <Text className="text-[13px] font-semibold text-accent underline">Xem thực đơn</Text>
          </Pressable>
        </View>
      ) : plan.status === "SUPERSEDED" ? (
        <View className="mt-2.5 rounded-[10px] bg-surface-2 px-2.5 py-2">
          <Text className="text-center text-[13px] font-semibold text-text-muted">Đã có đề xuất mới</Text>
        </View>
      ) : (
        <Button className="mt-2.5" size="sm" disabled={apply.isPending} onPress={() => apply.mutate(messageId)}>
          {apply.isPending ? "Đang thêm…" : updates ? "Đồng ý, cập nhật thực đơn" : "Đồng ý, thêm vào thực đơn"}
        </Button>
      )}
      {apply.isError && <IconText className="mt-2">{apply.error.message}</IconText>}
    </View>
  )
}

/** Món giữ hiện mờ, món bỏ gạch ngang, món thêm có dấu +; rồi đạm, tinh bột, béo so với mức. */
function DayDetail({ day }: { day: MealPlanDay }) {
  const rows: { line: MealPlanLine; kind: "keep" | "del" | "add" }[] = [
    ...day.kept.map((line) => ({ line, kind: "keep" as const })),
    ...day.removed.map((line) => ({ line, kind: "del" as const })),
    ...day.added.map((line) => ({ line, kind: "add" as const })),
  ]
  const sums = [
    { label: "Đạm", value: day.total.proteinG, target: day.target.proteinG },
    { label: "Tinh bột", value: day.total.carbG, target: day.target.carbG },
    { label: "Béo", value: day.total.fatG, target: day.target.fatG },
  ]
  return (
    <View className="pb-2.5">
      {MEALS.map((m) => {
        const items = rows.filter((r) => r.line.meal === m.value)
        if (items.length === 0) return null
        return (
          <View key={m.value}>
            <Text className="mt-2.5 text-xs font-bold text-text-muted">{m.short}</Text>
            {items.map(({ line, kind }, i) => {
              const portion = `${formatNumber(line.servings)} phần`
              return (
                <View
                  key={`${kind}-${line.entryId ?? line.foodId}-${i}`}
                  accessible
                  // Dấu + và gạch ngang không tới trình đọc màn hình: nói thành chữ.
                  accessibilityLabel={`${kind === "add" ? "Thêm " : kind === "del" ? "Bỏ " : ""}${line.nameVi}, ${portion}`}
                  className="mt-1 flex-row items-baseline gap-1.5"
                >
                  <Text className={cn("w-3 font-extrabold", kind === "add" ? "text-success" : "text-danger")}>
                    {kind === "add" ? "+" : kind === "del" ? "−" : ""}
                  </Text>
                  <Text
                    className={cn(
                      "min-w-0 flex-1 text-sm",
                      kind === "add" ? "text-text" : "text-text-muted",
                      kind === "del" && "line-through",
                    )}
                  >
                    {line.nameVi}
                  </Text>
                  <Text className="text-xs text-text-muted" style={NUM}>
                    {portion}
                  </Text>
                </View>
              )
            })}
          </View>
        )
      })}
      <View className="mt-2.5 flex-row gap-1.5">
        {sums.map((s) => (
          <View key={s.label} className="flex-1 rounded-[10px] bg-surface-2 px-2 py-1.5">
            <Text className="text-[11px] text-text-muted">{s.label}</Text>
            <Text className="text-xs font-bold text-text" style={NUM} numberOfLines={1}>
              {formatNumber(s.value)} / {formatNumber(s.target)} g
            </Text>
          </View>
        ))}
      </View>
    </View>
  )
}
