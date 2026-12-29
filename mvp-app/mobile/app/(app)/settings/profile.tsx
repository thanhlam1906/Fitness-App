import { useState } from "react"
import { View } from "react-native"
import { MEALS } from "@/features/nutrition/types"
import {
  EQUIPMENT_OPTIONS,
  EXPERIENCE_LEVELS,
  GENDERS,
  GOALS,
  HEIGHT_CM,
  WEIGHT_KG,
  labelOf,
  type BodyFat,
} from "@/features/profile/types"
import { formatKg, formatNumber } from "@/lib/format"
import { Button } from "~/components/ui/Button"
import { Input } from "~/components/ui/Input"
import { Skeleton } from "~/components/ui/Skeleton"
import { useNutritionSettings, usePatchNutritionSettings } from "~/features/nutrition/api/useNutritionSettings"
import { TargetSheet } from "~/features/nutrition/components/TargetSheet"
import { ChipListSheet } from "~/features/profile/components/ChipListSheet"
import { ChoiceSheet, ToggleSheet } from "~/features/profile/components/ChoiceSheet"
import { MeasureSheet } from "~/features/profile/components/MeasureSheet"
import { MetricEditor } from "~/features/profile/components/MetricEditor"
import { EditSheet, ProfileGroup, ProfileRow } from "~/features/profile/components/ProfileRow"
import { LoadState, SettingsSubLayout } from "~/features/profile/components/SettingsSubLayout"
import { usePatchProfile, useProfile, useSaveBodyMetric } from "~/features/profile/api/useProfile"

type SheetId =
  | "weight" | "height" | "waist" | "neck" | "hip"
  | "name" | "gender" | "birthYear"
  | "target" | "meals" | "avoid" | "allergies"
  | "goal" | "experience" | "sessions" | "equipment"

const THIS_YEAR = new Date().getFullYear()
const MEAL_OPTIONS = MEALS.map((m) => ({ value: m.value, label: m.label }))
// Số dòng của từng nhóm, để khung chờ đúng bố cục.
const SKELETON_GROUPS = [5, 3, 4, 4]

const cm = (v: number | null | undefined) => (v == null ? "Chưa đo" : `${formatNumber(v)} cm`)
const list = (items: string[]) => (items.length === 0 ? "Chưa có" : items.join(", "))

function bodyFatText(f: BodyFat) {
  if (f.status === "OK") return `${f.pct}%`
  if (f.status === "NEED_GENDER") return "Cần giới tính"
  if (f.status === "OUT_OF_RANGE") return "Kiểm lại số đo"
  return "—"
}

/**
 * Cài đặt › Hồ sơ — bản mobile của ProfilePage web: bốn nhóm, mỗi thông tin một dòng mảnh, bấm thì tấm sửa trượt lên
 * (design-dinh-duong-v1 §7.1, mockup màn 3). Mỡ cơ thể do máy chủ tính từ số đo vòng, chỉ đọc.
 */
export default function ProfileScreen() {
  const profile = useProfile()
  const nutrition = useNutritionSettings()
  const patch = usePatchProfile()
  const saveMetric = useSaveBodyMetric(true)
  const patchNutrition = usePatchNutritionSettings()
  const [sheet, setSheet] = useState<SheetId | null>(null)

  if (!profile.data || !nutrition.data) {
    return (
      <SettingsSubLayout title="Hồ sơ">
        <LoadState
          error={profile.error ?? nutrition.error}
          skeleton={SKELETON_GROUPS.map((rows, i) => (
            <View key={i} className="mt-6">
              <Skeleton className="h-4 w-28" />
              <View className="mt-2" style={{ height: rows * 48 }}>
                <Skeleton className="h-full" />
              </View>
            </View>
          ))}
        />
      </SettingsSubLayout>
    )
  }

  const data = profile.data
  const metric = data.latestBodyMetric
  const prefs = nutrition.data
  const open = (id: SheetId) => {
    // Lỗi của lần lưu trước thuộc tấm khác, không mang sang tấm mới.
    patch.reset()
    saveMetric.reset()
    patchNutrition.reset()
    setSheet(id)
  }
  const close = () => setSheet(null)
  const sheetProps = (id: SheetId) => ({ open: sheet === id, onClose: close })

  return (
    <SettingsSubLayout title="Hồ sơ">
      <ProfileGroup title="Chỉ số cơ thể">
        <ProfileRow label="Cân nặng" value={formatKg(metric?.weightKg)} onPress={() => open("weight")} />
        <ProfileRow label="Chiều cao" value={metric?.heightCm == null ? "—" : `${metric.heightCm} cm`} onPress={() => open("height")} />
        <ProfileRow label="Vòng eo" value={cm(metric?.waistCm)} onPress={() => open("waist")} />
        <ProfileRow label="Vòng cổ" value={cm(metric?.neckCm)} onPress={() => open("neck")} />
        {data.gender === "F" && <ProfileRow label="Vòng mông" value={cm(metric?.hipCm)} onPress={() => open("hip")} />}
        <ProfileRow label="Mỡ cơ thể" value={bodyFatText(data.bodyFat)} />
      </ProfileGroup>

      <ProfileGroup title="Thông tin cá nhân">
        <ProfileRow label="Họ tên" value={data.fullName ?? "—"} onPress={() => open("name")} />
        <ProfileRow label="Giới tính" value={labelOf(GENDERS, data.gender)} onPress={() => open("gender")} />
        <ProfileRow label="Năm sinh" value={data.birthYear?.toString() ?? "—"} onPress={() => open("birthYear")} />
      </ProfileGroup>

      <ProfileGroup title="Dinh dưỡng">
        <ProfileRow
          label="Mức ăn mỗi ngày"
          value={prefs.target ? `${formatNumber(prefs.target.kcal)} calo` : "—"}
          onPress={() => open("target")}
        />
        <ProfileRow
          label="Bữa ăn"
          // "Sáng, trưa, tối, phụ": chỉ viết hoa chữ đầu như một câu.
          value={MEALS.filter((m) => prefs.meals.includes(m.value))
            .map((m, i) => (i === 0 ? m.short : m.short.toLowerCase()))
            .join(", ")}
          onPress={() => open("meals")}
        />
        <ProfileRow label="Không ăn" value={list(prefs.avoid)} onPress={() => open("avoid")} />
        <ProfileRow label="Dị ứng" value={list(prefs.allergies)} onPress={() => open("allergies")} />
      </ProfileGroup>

      <ProfileGroup title="Tập luyện">
        <ProfileRow label="Mục tiêu" value={labelOf(GOALS, data.goal)} onPress={() => open("goal")} />
        <ProfileRow label="Kinh nghiệm" value={labelOf(EXPERIENCE_LEVELS, data.experience)} onPress={() => open("experience")} />
        <ProfileRow
          label="Số buổi mỗi tuần"
          value={data.sessionsPerWeek == null ? "—" : `${data.sessionsPerWeek} buổi`}
          onPress={() => open("sessions")}
        />
        <ProfileRow
          label="Thiết bị"
          value={data.equipment.length === 0 ? "Chưa khai" : data.equipment.map((e) => labelOf(EQUIPMENT_OPTIONS, e)).join(", ")}
          onPress={() => open("equipment")}
        />
      </ProfileGroup>

      {/* Chỉ dựng tấm đang mở: ô nhập mỗi lần mở lấy lại số mới nhất, không giữ chữ gõ dở của lần trước. */}
      {sheet === "weight" && (
        <EditSheet title="Cân nặng" {...sheetProps("weight")} error={saveMetric.error}>
          <MetricEditor
            unit="kg"
            decimal
            {...WEIGHT_KG}
            initial={metric?.weightKg}
            pending={saveMetric.isPending}
            onSave={(weightKg) => saveMetric.mutate({ weightKg }, { onSuccess: close })}
          />
        </EditSheet>
      )}
      {sheet === "height" && (
        <EditSheet title="Chiều cao" {...sheetProps("height")} error={saveMetric.error}>
          <MetricEditor
            unit="cm"
            decimal
            {...HEIGHT_CM}
            initial={metric?.heightCm}
            pending={saveMetric.isPending}
            onSave={(heightCm) => saveMetric.mutate({ heightCm }, { onSuccess: close })}
          />
        </EditSheet>
      )}
      {(sheet === "waist" || sheet === "neck" || sheet === "hip") && (
        <MeasureSheet
          kind={sheet}
          gender={data.gender}
          initial={metric && { waist: metric.waistCm, neck: metric.neckCm, hip: metric.hipCm }[sheet]}
          {...sheetProps(sheet)}
        />
      )}
      {sheet === "name" && (
        <EditSheet title="Họ tên" {...sheetProps("name")} error={patch.error}>
          <NameEditor
            initial={data.fullName ?? ""}
            pending={patch.isPending}
            onSave={(fullName) => patch.mutate({ fullName }, { onSuccess: close })}
          />
        </EditSheet>
      )}
      {sheet === "gender" && (
        <ChoiceSheet
          title="Giới tính"
          options={GENDERS}
          value={data.gender}
          pending={patch.isPending}
          error={patch.error}
          onPick={(gender) => patch.mutate({ gender }, { onSuccess: close })}
          {...sheetProps("gender")}
        />
      )}
      {sheet === "birthYear" && (
        <EditSheet title="Năm sinh" {...sheetProps("birthYear")} error={patch.error}>
          {/* Cùng khoảng với cột chọn năm sinh ở onboarding. */}
          <MetricEditor
            label="Năm sinh"
            min={THIS_YEAR - 90}
            max={THIS_YEAR - 13}
            initial={data.birthYear}
            pending={patch.isPending}
            onSave={(birthYear) => patch.mutate({ birthYear }, { onSuccess: close })}
          />
        </EditSheet>
      )}
      {sheet === "target" && <TargetSheet {...sheetProps("target")} />}
      {sheet === "meals" && (
        <ToggleSheet
          title="Bữa ăn"
          options={MEAL_OPTIONS}
          values={prefs.meals}
          keepOne
          pending={patchNutrition.isPending}
          error={patchNutrition.error}
          onChange={(meals) => patchNutrition.mutate({ meals: meals as typeof prefs.meals })}
          {...sheetProps("meals")}
        />
      )}
      {sheet === "avoid" && (
        <ChipListSheet
          title="Không ăn"
          placeholder="Ví dụ: nội tạng"
          items={prefs.avoid}
          pending={patchNutrition.isPending}
          error={patchNutrition.error}
          onChange={(avoid) => patchNutrition.mutate({ avoid })}
          {...sheetProps("avoid")}
        />
      )}
      {sheet === "allergies" && (
        <ChipListSheet
          title="Dị ứng"
          placeholder="Ví dụ: đậu phộng"
          items={prefs.allergies}
          pending={patchNutrition.isPending}
          error={patchNutrition.error}
          onChange={(allergies) => patchNutrition.mutate({ allergies })}
          {...sheetProps("allergies")}
        />
      )}
      {sheet === "goal" && (
        <ChoiceSheet
          title="Mục tiêu"
          options={GOALS}
          value={data.goal}
          pending={patch.isPending}
          error={patch.error}
          onPick={(goal) => patch.mutate({ goal }, { onSuccess: close })}
          {...sheetProps("goal")}
        />
      )}
      {sheet === "experience" && (
        <ChoiceSheet
          title="Kinh nghiệm"
          options={EXPERIENCE_LEVELS}
          value={data.experience}
          pending={patch.isPending}
          error={patch.error}
          onPick={(experience) => patch.mutate({ experience }, { onSuccess: close })}
          {...sheetProps("experience")}
        />
      )}
      {sheet === "sessions" && (
        <EditSheet title="Số buổi mỗi tuần" {...sheetProps("sessions")} error={patch.error}>
          <MetricEditor
            unit="buổi"
            min={2}
            max={6}
            initial={data.sessionsPerWeek}
            pending={patch.isPending}
            onSave={(sessionsPerWeek) => patch.mutate({ sessionsPerWeek }, { onSuccess: close })}
          />
        </EditSheet>
      )}
      {sheet === "equipment" && (
        <ToggleSheet
          title="Thiết bị"
          options={EQUIPMENT_OPTIONS}
          values={data.equipment}
          pending={patch.isPending}
          error={patch.error}
          onChange={(equipment) => patch.mutate({ equipment })}
          {...sheetProps("equipment")}
        />
      )}
    </SettingsSubLayout>
  )
}

function NameEditor({ initial, pending, onSave }: { initial: string; pending: boolean; onSave: (name: string) => void }) {
  const [value, setValue] = useState(initial)
  const name = value.trim()
  // Cùng luật với ProfileService: 2 tới 100 ký tự sau khi bỏ khoảng trắng hai đầu.
  const valid = name.length >= 2 && name.length <= 100
  const save = () => valid && !pending && onSave(name)
  return (
    <View className="gap-4">
      <Input
        accessibilityLabel="Họ tên"
        maxLength={100}
        returnKeyType="done"
        value={value}
        onChangeText={setValue}
        onSubmitEditing={save}
      />
      <Button disabled={!valid || pending} onPress={save}>
        {pending ? "Đang lưu…" : "Lưu"}
      </Button>
    </View>
  )
}
