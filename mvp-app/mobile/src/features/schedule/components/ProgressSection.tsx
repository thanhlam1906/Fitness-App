import { Pressable, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { ChevronRight } from "lucide-react-native"
import Svg, { Circle, Line, Polyline } from "react-native-svg"
import { formatNumber } from "@/lib/format"
import type { ScheduledWorkoutView } from "@/features/schedule/types"
import { fullWeekStreak } from "@/features/schedule/utils/weeks"
import { Skeleton } from "~/components/ui/Skeleton"
import { useProgress } from "~/features/profile/api/useProfile"
import { useColors } from "~/lib/theme"

const WEEKS = 8
const CW = 318
const CH = 80
const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Khối Tiến bộ cuối màn Lịch, bản mobile của ProgressSection web (doc/mockup-giao-dien-moi, duyệt 12-28).
 * Tổng tạ lấy từ ProgressService (backend tính), chuỗi tuần và số buổi đếm từ lịch. Chưa tập buổi nào thì
 * không hiện: ba số 0 chỉ làm nản. Khác web: không có ô rê chuột từng tuần vì điện thoại không có chuột.
 */
export function ProgressSection({ workouts }: { workouts: ScheduledWorkoutView[] }) {
  const colors = useColors()
  const router = useRouter()
  const progress = useProgress(WEEKS)
  const done = workouts.filter((w) => w.status === "DONE").length
  if (done === 0) return null
  const weekly = progress.data?.weekly ?? []
  const last = weekly.at(-1)?.tonnageKg

  return (
    <View className="mt-7">
      <View className="flex-row items-baseline justify-between">
        <Text accessibilityRole="header" className="text-[17px] font-bold text-text">
          Tiến bộ
        </Text>
        <Pressable
          accessibilityRole="link"
          hitSlop={8}
          onPress={() => router.push("/settings/progress")}
          className="flex-row items-center gap-0.5"
        >
          <Text className="text-[13px] font-semibold text-text">Xem thêm</Text>
          <ChevronRight size={14} color={colors.text} />
        </Pressable>
      </View>
      <View className="mt-2.5 rounded-lg bg-surface p-4">
        <View className="flex-row gap-2">
          <Stat value={last == null ? null : formatNumber(Math.round(last))} unit="kg" label="7 ngày qua" loading={progress.isLoading} />
          <Stat value={String(fullWeekStreak(workouts))} unit="tuần" label="liền tập đủ buổi" />
          <Stat value={String(done)} label="buổi đã tập" />
        </View>
        {progress.isLoading ? (
          <View accessible accessibilityLabel="Đang tải">
            <Skeleton className="mt-4.5 h-[112px]" />
          </View>
        ) : (
          weekly.some((w) => w.tonnageKg > 0) && <TonnageLine weekly={weekly} />
        )}
      </View>
    </View>
  )
}

function Stat({ value, unit, label, loading = false }: { value: string | null; unit?: string; label: string; loading?: boolean }) {
  return (
    <View className="flex-1">
      {loading ? (
        <View accessible accessibilityLabel="Đang tải">
          <Skeleton className="h-[22px] w-16" />
        </View>
      ) : (
        <Text className="text-[22px] font-extrabold leading-[24px] tracking-[-0.4px] text-text" style={NUM}>
          {value ?? "—"}
          {unit && value != null && <Text className="text-[13px] font-semibold"> {unit}</Text>}
        </Text>
      )}
      <Text className="mt-1 text-xs leading-4 text-text-muted">{label}</Text>
    </View>
  )
}

/** Đường tổng tạ từng tuần cuộn 7 ngày, cũ trước. Trục dưới không về 0 để thấy rõ đi lên hay đi xuống. */
function TonnageLine({ weekly }: { weekly: { from: string; tonnageKg: number }[] }) {
  const colors = useColors()
  const values = weekly.map((w) => w.tonnageKg)
  const hi = Math.max(...values)
  const min = Math.min(...values)
  const lo = min - (hi - min) * 0.15
  const step = CW / Math.max(1, values.length - 1)
  const pts = values.map((v, i) => [i * step, hi === min ? CH / 2 : CH - ((v - lo) / (hi - lo)) * CH] as const)
  const [lx, ly] = pts[pts.length - 1]
  return (
    <View className="mt-4.5">
      <Text className="text-[13px] text-text-muted">Tổng tạ mỗi tuần, kg</Text>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Tổng tạ ${WEEKS} tuần, 7 ngày qua ${formatNumber(Math.round(values[values.length - 1]))} kg`}
        className="mt-2.5"
      >
        <Svg width="100%" style={{ aspectRatio: CW / (CH + 8) }} viewBox={`-4 -4 ${CW + 8} ${CH + 8}`}>
          <Line x1={0} y1={CH} x2={CW} y2={CH} stroke={colors.border} strokeWidth={1} />
          <Polyline
            points={pts.map((p) => p.join(",")).join(" ")}
            fill="none"
            stroke={colors.text}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Circle cx={lx} cy={ly} r={4} fill={colors.text} />
        </Svg>
      </View>
      <View className="mt-1 flex-row justify-between">
        <Text className="text-[11px] text-text-muted">{WEEKS} tuần trước</Text>
        <Text className="text-[11px] text-text-muted">7 ngày qua</Text>
      </View>
    </View>
  )
}
