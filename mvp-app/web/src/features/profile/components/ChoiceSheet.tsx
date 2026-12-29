import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/cn"
import { EditSheet } from "@/features/profile/components/ProfileRow"

type Option = { value: string; label: string }

const LIST = "divide-y divide-[var(--color-border)] overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]"

function OptionRow({
  role,
  label,
  checked,
  disabled,
  onClick,
}: {
  role: "radio" | "checkbox"
  label: string
  checked: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-left text-title",
        "hover:bg-[var(--color-surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)]",
        "disabled:opacity-50 disabled:hover:bg-transparent",
      )}
    >
      {label}
      {checked && <Check aria-hidden className="size-4 text-[var(--color-accent)]" strokeWidth={3} />}
    </button>
  )
}

/** Chọn một (Giới tính, Mục tiêu, Kinh nghiệm): bấm là lưu, lưu xong thì nơi gọi đóng tấm. */
export function ChoiceSheet({
  title,
  options,
  value,
  pending,
  error,
  onPick,
  open,
  onClose,
}: {
  title: string
  options: readonly Option[]
  value: string | null
  pending: boolean
  error: Error | null
  onPick: (value: string) => void
  open: boolean
  onClose: () => void
}) {
  return (
    <EditSheet title={title} open={open} onClose={onClose} error={error}>
      <div role="radiogroup" aria-label={title} className={LIST}>
        {options.map((o) => (
          <OptionRow
            key={o.value}
            role="radio"
            label={o.label}
            checked={o.value === value}
            // Đang lưu thì bỏ qua lần bấm thay vì khoá nút: khoá làm cả danh sách nháy mờ mỗi lần chọn.
            onClick={() => !pending && (o.value === value ? onClose() : onPick(o.value))}
          />
        ))}
      </div>
    </EditSheet>
  )
}

/** Chọn nhiều (Thiết bị, Bữa ăn): bấm là lưu, "Xong" để đóng. keepOne: không cho tắt mục cuối. */
export function ToggleSheet({
  title,
  options,
  values,
  keepOne = false,
  pending,
  error,
  onChange,
  open,
  onClose,
}: {
  title: string
  options: readonly Option[]
  values: readonly string[]
  keepOne?: boolean
  pending: boolean
  error: Error | null
  onChange: (values: string[]) => void
  open: boolean
  onClose: () => void
}) {
  return (
    <EditSheet title={title} open={open} onClose={onClose} error={error}>
      <div className={LIST}>
        {options.map((o) => {
          const on = values.includes(o.value)
          return (
            <OptionRow
              key={o.value}
              role="checkbox"
              label={o.label}
              checked={on}
              disabled={keepOne && on && values.length === 1}
              onClick={() => !pending && onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
            />
          )
        })}
      </div>
      <Button className="mt-5 w-full" onClick={onClose}>
        Xong
      </Button>
    </EditSheet>
  )
}
