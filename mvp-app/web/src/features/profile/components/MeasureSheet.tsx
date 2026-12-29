import { useSaveBodyMetric } from "@/features/profile/api/useProfile"
import { EditSheet } from "@/features/profile/components/ProfileRow"
import { MetricEditor } from "@/features/profile/components/MetricEditor"

export type MeasureKind = "waist" | "neck" | "hip"

// Khoảng hợp lệ khớp BodyMetricRequest của máy chủ (design-dinh-duong-v1 §7.1b).
const KINDS = {
  waist: { title: "Vòng eo", field: "waistCm", min: 40, max: 200 },
  neck: { title: "Vòng cổ", field: "neckCm", min: 20, max: 70 },
  hip: { title: "Vòng mông", field: "hipCm", min: 50, max: 200 },
} as const

/** Hai dòng hướng dẫn theo bảng §7.1b. Đo sai chỗ là % mỡ sai, nên đây là ngoại lệ của luật không câu giải thích. */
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

/** Chỗ quấn thước trên hình người (mockup 3c): [y, x trái, x phải]. Eo nữ đo cao hơn rốn, chỗ nhỏ nhất. */
function tape(kind: MeasureKind, gender: string | null): [number, number, number] {
  if (kind === "neck") return [32, 50, 70]
  if (kind === "hip") return [114, 29, 91]
  return [gender === "F" ? 80 : 92, 31, 89]
}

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
  const save = useSaveBodyMetric(true)
  const k = KINDS[kind]
  const [y, x1, x2] = tape(kind, gender)

  return (
    <EditSheet title={k.title} open={open} onClose={onClose} error={save.error}>
      <div className="flex items-center gap-3.5 rounded-[var(--radius-md)] bg-[var(--color-surface-2)] p-3">
        <svg viewBox="0 0 120 150" aria-hidden className="w-24 flex-none">
          {/* Viền màu chữ mờ: màu viền khung gần trùng nền xám ở giao diện Đen trắng, hình chìm mất. */}
          <g className="fill-[var(--color-surface)] stroke-[var(--color-text-muted)]" strokeWidth={1.2}>
            <circle cx="60" cy="16" r="11" />
            <path d="M53 29h14v6q22 3 28 14l5 46q1 6-5 5l-6-38v42q1 22-3 46H34q-4-24-3-46V58l-6 38q-6 1-5-5l5-46q6-11 28-14z" />
          </g>
          <circle cx="60" cy="92" r="1.8" className="fill-[var(--color-text-muted)]" />
          <g className="stroke-[var(--color-accent)]" strokeWidth={3} strokeLinecap="round">
            <line x1={x1} y1={y} x2={x2} y2={y} />
            <line x1={x1} y1={y - 6} x2={x1} y2={y + 6} />
            <line x1={x2} y1={y - 6} x2={x2} y2={y + 6} />
          </g>
        </svg>
        <ul className="flex flex-col gap-2 text-meta leading-[1.45] text-[var(--color-text-muted)]">
          {guide(kind, gender).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <div className="mt-4">
        <MetricEditor
          unit="cm"
          step="0.5"
          min={k.min}
          max={k.max}
          initial={initial}
          pending={save.isPending}
          onSave={(cm) => save.mutate({ [k.field]: cm }, { onSuccess: onClose })}
        />
      </div>
    </EditSheet>
  )
}
