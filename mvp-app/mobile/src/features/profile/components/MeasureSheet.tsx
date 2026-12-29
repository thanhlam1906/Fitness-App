import { Text, View } from "react-native"
import Svg, { Circle, G, Line, Path } from "react-native-svg"
import { useSaveBodyMetric } from "~/features/profile/api/useProfile"
import { MetricEditor } from "~/features/profile/components/MetricEditor"
import { EditSheet } from "~/features/profile/components/ProfileRow"
import { useColors } from "~/lib/theme"

export type MeasureKind = "waist" | "neck" | "hip"

// Khoảng hợp lệ khớp BodyMetricRequest của máy chủ (design-dinh-duong-v1 §7.1b).
const KINDS = {
  waist: { title: "Vòng eo", field: "waistCm", min: 40, max: 200 },
  neck: { title: "Vòng cổ", field: "neckCm", min: 20, max: 70 },
  hip: { title: "Vòng mông", field: "hipCm", min: 50, max: 200 },
} as const

/** Hai dòng hướng dẫn theo bảng §7.1b, cùng chữ với web. */
function guide(kind: MeasureKind, gender: string | null): [string, string] {
  if (kind === "neck") return ["Quấn thước ngay dưới yết hầu, hơi chếch xuống phía trước.", "Nhìn thẳng, không cúi, không ngửa."]
  if (kind === "hip") return ["Quấn thước chỗ to nhất của mông.", "Đứng thẳng, khép chân."]
  return [
    gender === "F"
      ? "Quấn thước chỗ nhỏ nhất của eo, sát da nhưng không siết."
      : "Quấn thước ngang rốn, sát da nhưng không siết.",
    "Thở ra bình thường, không hóp bụng. Nên đo buổi sáng, trước khi ăn.",
  ]
}

/** Chỗ quấn thước trên hình người: [y, x trái, x phải]. Eo nữ đo cao hơn rốn, chỗ nhỏ nhất. */
function tape(kind: MeasureKind, gender: string | null): [number, number, number] {
  if (kind === "neck") return [32, 50, 70]
  if (kind === "hip") return [114, 29, 91]
  return [gender === "F" ? 80 : 92, 31, 89]
}

/** Bản mobile của MeasureSheet web. Khác web: hình vẽ bằng react-native-svg, màu lấy từ theme thay class. */
export function MeasureSheet({
  kind,
  gender,
  initial,
  open,
  onClose,
}: {
  kind: MeasureKind
  gender: string | null
  initial: number | null | undefined
  open: boolean
  onClose: () => void
}) {
  const colors = useColors()
  const save = useSaveBodyMetric(true)
  const k = KINDS[kind]
  const [y, x1, x2] = tape(kind, gender)

  return (
    <EditSheet title={k.title} open={open} onClose={onClose} error={save.error}>
      <View className="flex-row items-center gap-3.5 rounded-md bg-surface-2 p-3">
        <Svg viewBox="0 0 120 150" width={96} height={120}>
          <G fill={colors.surface} stroke={colors["text-muted"]} strokeWidth={1.2}>
            <Circle cx={60} cy={16} r={11} />
            <Path d="M53 29h14v6q22 3 28 14l5 46q1 6-5 5l-6-38v42q1 22-3 46H34q-4-24-3-46V58l-6 38q-6 1-5-5l5-46q6-11 28-14z" />
          </G>
          <Circle cx={60} cy={92} r={1.8} fill={colors["text-muted"]} />
          <G stroke={colors.accent} strokeWidth={3} strokeLinecap="round">
            <Line x1={x1} y1={y} x2={x2} y2={y} />
            <Line x1={x1} y1={y - 6} x2={x1} y2={y + 6} />
            <Line x1={x2} y1={y - 6} x2={x2} y2={y + 6} />
          </G>
        </Svg>
        <View className="flex-1 gap-2">
          {guide(kind, gender).map((line) => (
            <Text key={line} className="text-[13px] leading-[19px] text-text-muted">
              {line}
            </Text>
          ))}
        </View>
      </View>
      <View className="mt-4">
        <MetricEditor
          unit="cm"
          decimal
          min={k.min}
          max={k.max}
          initial={initial}
          pending={save.isPending}
          onSave={(cm) => save.mutate({ [k.field]: cm }, { onSuccess: onClose })}
        />
      </View>
    </EditSheet>
  )
}
