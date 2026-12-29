import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import { X } from "lucide-react-native"
import { Button } from "~/components/ui/Button"
import { Input } from "~/components/ui/Input"
import { EditSheet } from "~/features/profile/components/ProfileRow"
import { useColors } from "~/lib/theme"

// Cùng giới hạn với NutritionSettingsService của máy chủ.
const MAX_ITEMS = 20
const MAX_LENGTH = 40

/**
 * Bản mobile của ChipListSheet web: thêm hay xoá là lưu luôn, "Xong" để đóng. Khoá nút khi đang lưu: hai lần bấm
 * nhanh cùng gửi danh sách cũ thì lần sau đè mất mục của lần trước.
 */
export function ChipListSheet({
  title,
  placeholder,
  items,
  pending,
  error,
  onChange,
  open,
  onClose,
}: {
  title: string
  placeholder: string
  items: string[]
  pending: boolean
  error: Error | null
  onChange: (items: string[]) => void
  open: boolean
  onClose: () => void
}) {
  const colors = useColors()
  const [text, setText] = useState("")
  const term = text.trim()
  const canAdd = term !== "" && !pending && items.length < MAX_ITEMS

  const add = () => {
    if (!canAdd) return
    setText("")
    if (items.some((i) => i.toLowerCase() === term.toLowerCase())) return
    onChange([...items, term])
  }

  return (
    <EditSheet title={title} open={open} onClose={onClose} error={error}>
      {items.length > 0 && (
        <View className="mb-3 flex-row flex-wrap gap-1.5">
          {items.map((item) => (
            <View key={item} className="h-8 flex-row items-center gap-1 rounded-full bg-surface-2 pr-1 pl-3">
              <Text className="text-sm font-semibold text-text">{item}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Xoá ${item}`}
                disabled={pending}
                hitSlop={8}
                onPress={() => onChange(items.filter((i) => i !== item))}
                className="size-6 items-center justify-center rounded-full"
              >
                <X size={14} color={colors["text-muted"]} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      <View className="flex-row gap-2">
        <Input
          accessibilityLabel={title}
          placeholder={placeholder}
          maxLength={MAX_LENGTH}
          returnKeyType="done"
          // Bấm Xong trên bàn phím là thêm, ô vẫn giữ bàn phím để gõ tiếp mục sau.
          submitBehavior="submit"
          className="flex-1"
          value={text}
          onChangeText={setText}
          onSubmitEditing={add}
        />
        <Button className="min-h-12 px-4" textClassName="text-sm" disabled={!canAdd} onPress={add}>
          Thêm
        </Button>
      </View>
      <Button className="mt-5" onPress={onClose}>
        Xong
      </Button>
    </EditSheet>
  )
}
