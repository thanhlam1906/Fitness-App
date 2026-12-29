import { useState } from "react"
import { Text, View } from "react-native"
import { Button } from "~/components/ui/Button"
import { Input } from "~/components/ui/Input"
import { cleanDecimal, parseDecimal } from "~/lib/number"

/**
 * Ô nhập một số, đơn vị nằm trong ô, nút Lưu bên dưới — tấm sửa của Hồ sơ và Lịch sử cân nặng, như MetricEditor web.
 * Khoảng hợp lệ giống backend (@Valid BodyMetricRequest), ngoài khoảng thì khoá nút Lưu.
 */
export function MetricEditor({
  label,
  unit,
  decimal,
  min,
  max,
  initial,
  pending,
  onSave,
}: {
  /** Tên ô cho trình đọc màn hình khi số không có đơn vị (năm sinh). */
  label?: string
  unit?: string
  decimal?: boolean
  min?: number
  max?: number
  initial: number | null | undefined
  pending: boolean
  onSave: (value: number) => void
}) {
  const [value, setValue] = useState(initial?.toString().replace(".", ",") ?? "")
  const parsed = parseDecimal(value)
  const valid = !Number.isNaN(parsed) && (min == null || parsed >= min) && (max == null || parsed <= max)
  const save = () => valid && !pending && onSave(parsed)

  return (
    <View className="gap-4">
      <View className="justify-center">
        <Input
          accessibilityLabel={label ?? unit}
          keyboardType={decimal ? "decimal-pad" : "number-pad"}
          returnKeyType="done"
          className="pr-14 text-xl font-bold"
          style={{ fontVariant: ["tabular-nums"] }}
          value={value}
          onChangeText={(t) => setValue(decimal ? cleanDecimal(t) : t.replace(/\D/g, ""))}
          onSubmitEditing={save}
        />
        {unit && <Text className="absolute right-3.5 text-sm text-text-muted">{unit}</Text>}
      </View>
      <Button disabled={!valid || pending} onPress={save}>
        {pending ? "Đang lưu…" : "Lưu"}
      </Button>
    </View>
  )
}
