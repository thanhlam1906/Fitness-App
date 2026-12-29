import { useRef, useState } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EditSheet } from "@/features/profile/components/ProfileRow"

// Cùng giới hạn với NutritionSettingsService của máy chủ.
const MAX_ITEMS = 20
const MAX_LENGTH = 40

/**
 * Danh sách tự gõ (Không ăn, Dị ứng; mockup 3b): thêm hay xoá là lưu luôn, "Xong" để đóng. Khoá nút khi đang lưu: hai
 * lần bấm nhanh cùng gửi danh sách cũ thì lần sau đè mất mục của lần trước.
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
  const [text, setText] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const term = text.trim()

  const add = () => {
    setText("")
    // Ô trống làm nút Thêm tắt, focus đang ở nút rơi về trang: đưa lại ô nhập để gõ tiếp mục sau.
    input.current?.focus()
    if (items.some((i) => i.toLowerCase() === term.toLowerCase())) return
    onChange([...items, term])
  }

  return (
    <EditSheet title={title} open={open} onClose={onClose} error={error}>
      {items.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-1.5">
          {items.map((item) => (
            <li
              key={item}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--color-surface-2)] pr-1 pl-3 text-sm font-semibold"
            >
              {item}
              <button
                type="button"
                aria-label={`Xoá ${item}`}
                disabled={pending}
                onClick={() => onChange(items.filter((i) => i !== item))}
                className="grid size-6 place-items-center rounded-full text-[var(--color-text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] disabled:opacity-40"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (term) add()
        }}
      >
        <Input
          ref={input}
          aria-label={title}
          placeholder={placeholder}
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" className="min-h-12 flex-none px-4 text-sm" disabled={!term || pending || items.length >= MAX_ITEMS}>
          Thêm
        </Button>
      </form>
      <Button className="mt-5 w-full" onClick={onClose}>
        Xong
      </Button>
    </EditSheet>
  )
}
