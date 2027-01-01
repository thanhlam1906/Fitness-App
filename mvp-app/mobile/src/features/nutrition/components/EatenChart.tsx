import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { ChartLine } from "lucide-react-native"
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg"
import { eatenChart, type HistoryRange, type MealHistory } from "@/features/nutrition/utils/history"
import { cn } from "@/lib/cn"
import { formatDayMonthShort, formatNumber } from "@/lib/format"
import { IconText } from "~/components/StatusViews"
import { Skeleton } from "~/components/ui/Skeleton"
import { useMealHistory } from "~/features/nutrition/api/useMeals"
import { useColors } from "~/lib/theme"

const RANGES: HistoryRange[] = [7, 30]
const NUM = { fontVariant: ["tabular-nums" as const] }
// Cỡ viewBox gần bằng bề ngang thẻ trên điện thoại nên chữ trong SVG giữ đúng cỡ.
const BOX = { width: 320, height: 170, left: 36, right: 8, top: 12, bottom: 24 }

/**
 * Bản mobile của web/src/features/nutrition/components/EatenChart.tsx (design-ghep-bua-v1): đường liền là calo đã ăn
 * từng ngày, đường đứt là mức đang dùng, chạm vào một ngày để xem số.
 */
export function EatenChart() {
  const [range, setRange] = useState<HistoryRange>(7)
  const history = useMealHistory(range)

  return (
    <View className="mt-4.5 rounded-[14px] border border-border bg-surface p-3.5">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-sm font-bold text-text">Mức ăn</Text>
        <View className="flex-row gap-1">
          {RANGES.map((r) => (
            <Pressable
              key={r}
              accessibilityRole="button"
              accessibilityState={{ selected: range === r }}
              onPress={() => setRange(r)}
              className={cn("h-8 justify-center rounded-[10px] px-2.5", range === r ? "bg-accent" : "bg-surface-2")}
            >
              <Text className={cn("text-[13px]", range === r ? "font-bold text-accent-fg" : "text-text-muted")}>
                {r} ngày
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {history.isPending ? (
        <View accessible accessibilityLabel="Đang tải">
          <Skeleton className="mt-3 h-44" />
        </View>
      ) : history.isError ? (
        <IconText className="mt-3">{history.error.message}</IconText>
      ) : (
        // Đổi khoảng ngày thì bỏ chọn.
        <Plot key={range} history={history.data} />
      )}
    </View>
  )
}

function Plot({ history }: { history: MealHistory }) {
  const colors = useColors()
  const [picked, setPicked] = useState<string | null>(null)
  const { days, targetKcal } = history
  const chart = eatenChart(days, targetKcal, BOX)
  if (!chart) {
    return (
      <IconText icon={ChartLine} tone="muted" className="justify-center py-8">
        Tích món đã ăn để xem biểu đồ
      </IconText>
    )
  }
  const at = chart.points.find((p) => p.date === picked)
  const plot = BOX.width - BOX.left - BOX.right
  // Mỗi ngày một dải dọc để chạm: chấm chỉ vài px, chạm trúng không nổi.
  const column = (plot / Math.max(1, days.length - 1) / BOX.width) * 100

  return (
    <View className="mt-3">
      <Svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} width="100%" style={{ aspectRatio: BOX.width / BOX.height }}>
        {chart.ticks.map((t) => (
          <Line key={`l${t.kcal}`} x1={BOX.left} x2={BOX.width - BOX.right} y1={t.y} y2={t.y} stroke={colors.border} />
        ))}
        {chart.ticks.map((t) => (
          <SvgText key={t.kcal} x={0} y={t.y + 3.5} fill={colors["text-muted"]} fontSize={10}>
            {formatNumber(t.kcal)}
          </SvgText>
        ))}
        {chart.targetY !== null && (
          <Line
            x1={BOX.left}
            x2={BOX.width - BOX.right}
            y1={chart.targetY}
            y2={chart.targetY}
            stroke={colors["text-muted"]}
            strokeWidth={1.5}
            strokeDasharray="6 5"
          />
        )}
        <Path d={chart.path} fill="none" stroke={colors.accent} strokeWidth={2.5} strokeLinejoin="round" />
        {chart.points.map((p) => (
          <Circle key={p.date} cx={p.x} cy={p.y} r={days.length > 7 ? 2.5 : 4} fill={colors.accent} />
        ))}
        {[0, Math.floor(days.length / 2), days.length - 1].map((i, n) => (
          <SvgText
            key={days[i].date}
            x={n === 0 ? BOX.left : n === 2 ? BOX.width - BOX.right : BOX.left + (i * plot) / (days.length - 1)}
            y={BOX.height - 6}
            fill={colors["text-muted"]}
            fontSize={10}
            textAnchor={n === 0 ? "start" : n === 2 ? "end" : "middle"}
          >
            {formatDayMonthShort(days[i].date)}
          </SvgText>
        ))}
      </Svg>
      {chart.points.map((p) => (
        <Pressable
          key={p.date}
          accessibilityRole="button"
          accessibilityLabel={`${formatDayMonthShort(p.date)}: ${formatNumber(p.kcal)} calo`}
          onPress={() => setPicked(p.date)}
          className="absolute bottom-0 top-0"
          style={{ left: `${(p.x / BOX.width) * 100 - column / 2}%`, width: `${column}%` }}
        />
      ))}
      {at && (
        <View
          pointerEvents="none"
          className="absolute rounded-lg border border-border bg-surface-2 px-2 py-1"
          // Nửa phải thì hộp nằm bên trái điểm để không tràn khỏi thẻ.
          style={{
            top: `${(at.y / BOX.height) * 100}%`,
            marginTop: -34,
            ...(at.x > BOX.width / 2
              ? { right: `${100 - (at.x / BOX.width) * 100}%` }
              : { left: `${(at.x / BOX.width) * 100}%` }),
          }}
        >
          <Text className="text-xs font-bold text-text" style={NUM}>
            {formatDayMonthShort(at.date)}: {formatNumber(at.kcal)} calo
          </Text>
        </View>
      )}
    </View>
  )
}
