import { Pressable, Text, View } from "react-native"
import { Check } from "lucide-react-native"
import { cn } from "@/lib/cn"
import { Button } from "~/components/ui/Button"
import { EditSheet } from "~/features/profile/components/ProfileRow"
import { useColors } from "~/lib/theme"

type Option = { value: string; label: string }

function OptionRow({
  role,
  label,
  checked,
  disabled,
  onPress,
}: {
  role: "radio" | "checkbox"
  label: string
  checked: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const colors = useColors()
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        "-mt-px min-h-12 flex-row items-center justify-between gap-3 border-t border-border px-3.5 active:bg-surface-2",
        disabled && "opacity-50",
      )}
    >
      <Text className="text-[15px] text-text">{label}</Text>
      {checked && <Check size={16} strokeWidth={3} color={colors.accent} />}
    </Pressable>
  )
}

const LIST = "overflow-hidden rounded-md border border-border bg-surface"

/** Bản mobile của ChoiceSheet web: bấm là lưu, lưu xong thì nơi gọi đóng tấm. */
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
      <View accessibilityRole="radiogroup" className={LIST}>
        {options.map((o) => (
          <OptionRow
            key={o.value}
            role="radio"
            label={o.label}
            checked={o.value === value}
            // Đang lưu thì bỏ qua lần bấm thay vì khoá nút, như web: khoá làm cả danh sách nháy mờ.
            onPress={() => !pending && (o.value === value ? onClose() : onPick(o.value))}
          />
        ))}
      </View>
    </EditSheet>
  )
}

/** Bản mobile của ToggleSheet web: bấm là lưu, "Xong" để đóng. keepOne: không cho tắt mục cuối. */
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
      <View className={LIST}>
        {options.map((o) => {
          const on = values.includes(o.value)
          return (
            <OptionRow
              key={o.value}
              role="checkbox"
              label={o.label}
              checked={on}
              disabled={keepOne && on && values.length === 1}
              onPress={() => !pending && onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
            />
          )
        })}
      </View>
      <Button className="mt-5" onPress={onClose}>
        Xong
      </Button>
    </EditSheet>
  )
}
