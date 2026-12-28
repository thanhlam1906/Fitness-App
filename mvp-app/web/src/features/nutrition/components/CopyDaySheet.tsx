import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetHeader } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { formatNumber } from "@/lib/format"
import { parseIso, toIso } from "@/features/schedule/utils/weeks"
import { useMealDay, useWeekMeals } from "@/features/nutrition/api/useMeals"
import { DayStrip } from "./DayStrip"

function lastDays(to: string, count: number): string[] {
  const end = parseIso(to)
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(end)
    d.setDate(end.getDate() - (count - i))
    return toIso(d)
  })
}

/**
 * Chép từ ngày khác (mockup khung 2c): chọn một trong 7 ngày trước, xem trước số món rồi thêm. Món sẵn có giữ nguyên,
 * món chép sang chưa tích đã ăn (spec §7.2).
 */
export function CopyDaySheet({
  open,
  to,
  copying,
  onClose,
  onCopy,
}: {
  open: boolean
  to: string
  copying: boolean
  onClose: () => void
  onCopy: (from: string) => void
}) {
  const days = lastDays(to, 7)
  const week = useWeekMeals(days)
  const [from, setFrom] = useState(days[days.length - 1])
  const source = useMealDay(from)
  const count = source.data?.entries.length ?? 0
  const target = parseIso(to)

  return (
    <Sheet open={open} onClose={onClose} label="Chép từ ngày khác" dismissible={!copying}>
      <SheetHeader title={`Chép vào ${target.getDate()}/${target.getMonth() + 1}`} onCancel={onClose} />
      <div className="px-4 pb-6">
        <DayStrip
          days={days}
          selected={from}
          hasMeals={(iso) => (week[days.indexOf(iso)]?.data?.entries.length ?? 0) > 0}
          onSelect={setFrom}
        />
        <div className="mt-3 text-center text-meta text-[var(--color-text-muted)]">
          {source.isPending ? (
            <Skeleton className="mx-auto h-4 w-48" />
          ) : count === 0 ? (
            "Ngày này chưa có món nào."
          ) : (
            // Số món đã có trên nút "Thêm N món" ngay dưới, ở đây chỉ còn tổng calo.
            <span className="num">
              <b className="font-bold text-[var(--color-text)]">{formatNumber(source.data?.planned.kcal ?? 0)}</b> calo
            </span>
          )}
        </div>
        <Button className="mt-3.5 w-full" disabled={count === 0 || copying} onClick={() => onCopy(from)}>
          {copying ? "Đang chép…" : count === 0 ? "Thêm vào ngày này" : `Thêm ${count} món vào ngày này`}
        </Button>
        <p className="mt-2 text-center text-xs text-[var(--color-text-muted)]">
          Món đã có vẫn giữ. Món chép sang chưa tích đã ăn.
        </p>
      </div>
    </Sheet>
  )
}
