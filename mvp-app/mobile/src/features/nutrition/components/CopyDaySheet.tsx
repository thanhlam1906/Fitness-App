import { useState } from "react"
import { Text, View } from "react-native"
import { parseIso, toIso } from "@/features/schedule/utils/weeks"
import { formatNumber } from "@/lib/format"
import { Button } from "~/components/ui/Button"
import { Sheet, SheetHeader } from "~/components/ui/Sheet"
import { Skeleton } from "~/components/ui/Skeleton"
import { useMealDay, useWeekMeals } from "~/features/nutrition/api/useMeals"
import { DayStrip } from "./DayStrip"

function lastDays(to: string, count: number): string[] {
  const end = parseIso(to)
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(end)
    d.setDate(end.getDate() - (count - i))
    return toIso(d)
  })
}

/** Bản mobile của CopyDaySheet web: chọn một trong 7 ngày trước, xem trước số món rồi thêm, không xoá món sẵn có. */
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
      <View className="px-4 pb-4">
        <DayStrip
          days={days}
          selected={from}
          hasMeals={(iso) => (week[days.indexOf(iso)]?.data?.entries.length ?? 0) > 0}
          onSelect={setFrom}
        />
        <View className="mt-3 items-center">
          {source.isPending ? (
            <View accessible accessibilityLabel="Đang tải">
              <Skeleton className="h-4 w-48" />
            </View>
          ) : (
            <Text className="text-[13px] text-text-muted">
              {/* Số món đã có trên nút "Thêm N món" ngay dưới, ở đây chỉ còn tổng calo. */}
              {count === 0 ? (
                "Ngày này chưa có món nào."
              ) : (
                <>
                  <Text className="font-bold text-text">{formatNumber(source.data?.planned.kcal ?? 0)}</Text> calo
                </>
              )}
            </Text>
          )}
        </View>
        <Button className="mt-3.5" disabled={count === 0 || copying} onPress={() => onCopy(from)}>
          {copying ? "Đang chép…" : count === 0 ? "Thêm vào ngày này" : `Thêm ${count} món vào ngày này`}
        </Button>
      </View>
    </Sheet>
  )
}
