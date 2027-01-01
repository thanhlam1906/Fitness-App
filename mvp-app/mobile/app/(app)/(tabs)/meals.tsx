import { useEffect, useState } from "react"
import { Pressable, Text, View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { Copy } from "lucide-react-native"
import { MEALS, type Food, type Meal, type MealEntry } from "@/features/nutrition/types"
import { parseIso, toIso } from "@/features/schedule/utils/weeks"
import { FoodPicker } from "~/components/FoodPicker"
import { Screen } from "~/components/Screen"
import { IconText } from "~/components/StatusViews"
import { Skeleton } from "~/components/ui/Skeleton"
import {
  useAddMeals,
  useCopyDay,
  useDeleteMeal,
  useFoods,
  useMealDay,
  usePatchMeal,
  useWeekMeals,
} from "~/features/nutrition/api/useMeals"
import { CopyDaySheet } from "~/features/nutrition/components/CopyDaySheet"
import { DayStrip } from "~/features/nutrition/components/DayStrip"
import { EatenChart } from "~/features/nutrition/components/EatenChart"
import { MealSection } from "~/features/nutrition/components/MealSection"
import { ServingsSheet } from "~/features/nutrition/components/ServingsSheet"
import { TotalsPanel } from "~/features/nutrition/components/TotalsPanel"
import { useColors } from "~/lib/theme"

function weekOf(iso: string): string[] {
  const d = parseIso(iso)
  const monday = new Date(d)
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday)
    day.setDate(monday.getDate() + i)
    return toIso(day)
  })
}

type Editing = { kind: "new"; food: Food; meal: Meal } | { kind: "edit"; entry: MealEntry }

/** Bản mobile của MealsPage web (doc/design-thuc-don-v1.md §7, mockup doc/mockup-thuc-don đã duyệt 12-01). */
export default function MealsScreen() {
  const colors = useColors()
  const [date, setDate] = useState(() => toIso(new Date()))
  // "Xem thực đơn" trên thẻ trợ lý mở đúng ngày đầu của thẻ (design-dinh-duong-v1 §7.3). Khác web: tab giữ màn đã mở,
  // nên theo dõi tham số thay vì chỉ đọc lúc dựng màn.
  const { date: asked } = useLocalSearchParams<{ date?: string }>()
  useEffect(() => {
    if (asked && /^\d{4}-\d{2}-\d{2}$/.test(asked)) setDate(asked)
  }, [asked])
  const days = weekOf(date)
  const week = useWeekMeals(days)
  const day = useMealDay(date)
  const foods = useFoods()
  const add = useAddMeals(date)
  const patch = usePatchMeal(date)
  const remove = useDeleteMeal(date)
  const copy = useCopyDay(date)

  const [pickFor, setPickFor] = useState<Meal | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [copyOpen, setCopyOpen] = useState(false)
  const error = add.error ?? patch.error ?? remove.error ?? copy.error

  function shiftWeek(dir: 1 | -1) {
    const d = parseIso(date)
    d.setDate(d.getDate() + dir * 7)
    setDate(toIso(d))
  }

  function save(servings: number, meal: Meal) {
    if (!editing) return
    const done = { onSuccess: () => setEditing(null) }
    if (editing.kind === "new") {
      add.mutate([{ meal, foodId: editing.food.id, servings, eaten: false }], done)
    } else {
      patch.mutate({ id: editing.entry.id, servings, meal }, done)
    }
  }

  return (
    <Screen>
      <Text className="text-[28px] font-extrabold text-text">Thực đơn</Text>
      <View className="mt-3.5">
        <DayStrip
          days={days}
          selected={date}
          hasMeals={(iso) => (week[days.indexOf(iso)]?.data?.entries.length ?? 0) > 0}
          onSelect={setDate}
          onShiftWeek={shiftWeek}
        />
      </View>

      {error && <IconText className="mt-3">{error.message}</IconText>}

      {day.isPending ? (
        <View accessible accessibilityLabel="Đang tải" className="mt-3">
          <Skeleton className="h-44 rounded-[14px]" />
          {MEALS.map((m) => (
            <View key={m.value} className="mt-4.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-10" />
            </View>
          ))}
        </View>
      ) : day.isError ? (
        <IconText className="mt-4">{day.error.message}</IconText>
      ) : (
        <View className="mt-3">
          <TotalsPanel day={day.data} />
          {MEALS.map((m) => (
            <MealSection
              key={m.value}
              label={m.label}
              entries={day.data.entries.filter((e) => e.meal === m.value)}
              onToggle={(e) => patch.mutate({ id: e.id, eaten: !e.eaten })}
              onEdit={(entry) => setEditing({ kind: "edit", entry })}
              onAdd={() => setPickFor(m.value)}
            />
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={() => setCopyOpen(true)}
            className="mt-4.5 h-11 flex-row items-center justify-center gap-2 rounded-[10px] border border-border bg-surface"
          >
            <Copy color={colors.text} size={16} />
            <Text className="text-sm font-semibold text-text">Chép từ ngày khác</Text>
          </Pressable>
        </View>
      )}

      <EatenChart />

      {pickFor && (
        <FoodPicker
          open
          title={`Thêm vào ${MEALS.find((m) => m.value === pickFor)?.label.toLowerCase()}`}
          foods={foods.data}
          onClose={() => setPickFor(null)}
          onPick={(food) => {
            setPickFor(null)
            setEditing({ kind: "new", food, meal: pickFor })
          }}
        />
      )}

      {editing && (
        <ServingsSheet
          key={editing.kind === "new" ? editing.food.id : editing.entry.id}
          open
          title={editing.kind === "new" ? editing.food.nameVi : editing.entry.foodName}
          portion={editing.kind === "new" ? editing.food : editing.entry}
          initialServings={editing.kind === "new" ? 1 : editing.entry.servings}
          initialMeal={editing.kind === "new" ? editing.meal : editing.entry.meal}
          saving={add.isPending || patch.isPending || remove.isPending}
          onClose={() => setEditing(null)}
          onSave={save}
          onDelete={
            editing.kind === "edit" ? () => remove.mutate(editing.entry.id, { onSuccess: () => setEditing(null) }) : undefined
          }
        />
      )}

      {copyOpen && (
        <CopyDaySheet
          open
          to={date}
          copying={copy.isPending}
          onClose={() => setCopyOpen(false)}
          onCopy={(from) => copy.mutate(from, { onSuccess: () => setCopyOpen(false) })}
        />
      )}
    </Screen>
  )
}
