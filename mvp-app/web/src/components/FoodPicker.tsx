import { useState } from "react"
import { ChevronRight, Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Sheet, SheetHeader, SHEET_FOCUS } from "@/components/ui/sheet"
import { ListRowsSkeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { filterFoods } from "@/lib/food"

type PickableFood = { id: string; nameVi: string; portionLabel: string; kcal: number }

/** Nhiều hơn thế thì gõ thêm chữ: khung trượt điện thoại không cần cuộn hàng trăm dòng. */
const LIMIT = 50

/**
 * Khung tìm món (mockup doc/mockup-thuc-don khung 2), dùng ở tab Thực đơn và nút "Đổi"/"Chọn món" của thẻ trợ lý.
 * Chỉ chọn được món trong danh sách admin quản lý: người tập không tự gõ số calo (design-thuc-don-v1 §2).
 */
export function FoodPicker<T extends PickableFood>({
  open,
  title,
  foods,
  onClose,
  onPick,
}: {
  open: boolean
  title: string
  /** undefined khi đang tải. */
  foods: T[] | undefined
  onClose: () => void
  onPick: (food: T) => void
}) {
  const [query, setQuery] = useState("")
  const shown = foods ? filterFoods(foods, query).slice(0, LIMIT) : []

  return (
    <Sheet open={open} onClose={onClose} label={title} className="h-[80dvh]">
      <SheetHeader title={title} onCancel={onClose} cancelLabel="Huỷ" />
      <div className="relative mx-4">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-[var(--color-text-muted)]"
        />
        <Input
          type="search"
          aria-label="Tìm món"
          placeholder="Tìm món, gõ không dấu cũng được"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-10"
        />
      </div>
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        {!foods ? (
          <ListRowsSkeleton count={6} />
        ) : shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--color-text-muted)]">
            Không có món nào khớp. Thử tên ngắn hơn, hoặc chọn món gần giống.
          </p>
        ) : (
          <ul>
            {shown.map((food) => (
              <li key={food.id} className="border-b border-[var(--color-border)]">
                <button
                  type="button"
                  onClick={() => onPick(food)}
                  className={cn("flex w-full items-center gap-3 py-3 text-left", SHEET_FOCUS)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-base">{food.nameVi}</span>
                    <span className="block text-xs text-[var(--color-text-muted)]">{food.portionLabel}</span>
                  </span>
                  <span className="num text-meta text-[var(--color-text-muted)]">{formatNumber(food.kcal)} calo</span>
                  <ChevronRight aria-hidden className="size-4 text-[var(--color-text-muted)]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  )
}
