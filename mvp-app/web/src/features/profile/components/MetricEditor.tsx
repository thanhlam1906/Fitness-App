import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

/** Ô nhập một số, đơn vị nằm trong ô, nút Lưu bên dưới. Dùng ở tấm sửa của Hồ sơ và màn Lịch sử cân nặng. */
export function MetricEditor({
  unit,
  step,
  min,
  max,
  initial,
  pending,
  onSave,
}: {
  unit: string
  step: string
  min?: number
  max?: number
  initial: number | null | undefined
  pending: boolean
  onSave: (value: number) => void
}) {
  const [value, setValue] = useState(initial?.toString() ?? "")
  const parsed = Number(value)
  const valid =
    value !== "" &&
    !Number.isNaN(parsed) &&
    (min == null || parsed >= min) &&
    (max == null || parsed <= max)

  return (
    // Form để Enter trong ô là lưu, như bấm nút. noValidate: trình duyệt chặn số lệch bước bằng bong bóng theo ngôn
    // ngữ của nó (Chrome tiếng Anh); khoảng hợp lệ đã kiểm ở valid.
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid && !pending) onSave(parsed)
      }}
    >
      <div className="relative">
        <Input
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          aria-label={unit}
          className="num pr-14 text-lg font-bold"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-[var(--color-text-muted)]"
        >
          {unit}
        </span>
      </div>
      <Button type="submit" className="w-full" disabled={!valid || pending}>
        {pending ? "Đang lưu…" : "Lưu"}
      </Button>
    </form>
  )
}
