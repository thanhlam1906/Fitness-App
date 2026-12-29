import { useState } from "react"
import { ScrollView, Text, View } from "react-native"
import type { NutritionSettings } from "@/features/nutrition/types"
import { carbOf } from "@/features/nutrition/utils/target"
import { formatNumber } from "@/lib/format"
import { IconText } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { Input } from "~/components/ui/Input"
import { Sheet } from "~/components/ui/Sheet"
import { Skeleton } from "~/components/ui/Skeleton"
import { useClearTarget, useNutritionSettings, useSaveTarget } from "~/features/nutrition/api/useNutritionSettings"

// Cùng giới hạn với NutritionTargetRequest của máy chủ.
const MAX_KCAL = 6000
const MAX_GRAMS = 500

/** Bản mobile của TargetSheet web: sửa calo, đạm, béo; tinh bột là phần calo còn lại, không cho sửa. */
export function TargetSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useNutritionSettings()
  return (
    <Sheet open={open} onClose={onClose} label="Mức ăn mỗi ngày">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-5 pb-6">
        <Text className="text-xl font-extrabold text-text">Mức ăn mỗi ngày</Text>
        {settings.data ? (
          <TargetForm settings={settings.data} onDone={onClose} />
        ) : (
          <View accessibilityLabel="Đang tải" className="mt-4 gap-4">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-[74px]" />
            ))}
            <Skeleton className="h-12" />
          </View>
        )}
      </ScrollView>
    </Sheet>
  )
}

function TargetForm({ settings, onDone }: { settings: NutritionSettings; onDone: () => void }) {
  const { target, minKcal } = settings
  const suggested = target?.suggested ?? null
  const [kcal, setKcal] = useState(target?.kcal.toString() ?? "")
  const [protein, setProtein] = useState(target?.proteinG.toString() ?? "")
  const [fat, setFat] = useState(target?.fatG.toString() ?? "")
  const save = useSaveTarget()
  const clear = useClearTarget()

  const k = whole(kcal)
  const p = whole(protein)
  const f = whole(fat)
  const kcalError =
    k == null
      ? null
      : k < minKcal
        ? `Tối thiểu ${formatNumber(minKcal)} calo`
        : k > MAX_KCAL
          ? `Tối đa ${formatNumber(MAX_KCAL)} calo`
          : null
  const gramError = (g: number | null) => (g != null && g > MAX_GRAMS ? `Tối đa ${MAX_GRAMS} g` : null)
  const carb = k != null && p != null && f != null ? carbOf(k, p, f) : null
  const over = carb != null && carb < 0
  const valid = k != null && p != null && f != null && !kcalError && !gramError(p) && !gramError(f) && !over
  const busy = save.isPending || clear.isPending
  const failed = save.error ?? clear.error

  return (
    <>
      <Field label="Calo" unit="calo" value={kcal} onChange={setKcal} hint={suggested?.kcal} error={kcalError} />
      <Field
        label="Đạm"
        unit="g"
        value={protein}
        onChange={setProtein}
        hint={suggested?.proteinG}
        error={gramError(p)}
      />
      <Field label="Béo" unit="g" value={fat} onChange={setFat} hint={suggested?.fatG} error={gramError(f)} />
      <View className="mt-4 flex-row items-center justify-between rounded-md bg-surface-2 px-3.5 py-3">
        <Text className="text-sm text-text-muted">Tinh bột</Text>
        <Text className="text-base font-bold text-text">{carb == null || over ? "—" : `${formatNumber(carb)} g`}</Text>
      </View>
      {over && <Text className="mt-1 text-xs font-semibold text-danger">Đạm và béo đã vượt số calo</Text>}
      {failed && <IconText className="mt-3">Lưu thất bại: {failed.message}</IconText>}
      <Button
        className="mt-4"
        disabled={!valid || busy}
        onPress={() =>
          k != null && p != null && f != null && save.mutate({ kcal: k, proteinG: p, fatG: f }, { onSuccess: onDone })
        }
      >
        Lưu
      </Button>
      {/* Chưa đủ hồ sơ thì không có gợi ý để về (spec §7.2). */}
      {target?.custom && suggested && (
        <Button
          variant="ghost"
          className="mt-1"
          disabled={busy}
          onPress={() => clear.mutate(undefined, { onSuccess: onDone })}
        >
          Về mức gợi ý
        </Button>
      )}
    </>
  )
}

function Field({
  label,
  unit,
  value,
  onChange,
  hint,
  error,
}: {
  label: string
  unit: string
  value: string
  onChange: (v: string) => void
  hint: number | undefined
  error: string | null
}) {
  return (
    <View className="mt-4">
      <Text className="text-[13px] text-text-muted">{label}</Text>
      <View className="mt-1.5 justify-center">
        <Input
          accessibilityLabel={label}
          keyboardType="number-pad"
          invalid={error != null}
          className="pr-14 text-xl font-bold"
          style={{ fontVariant: ["tabular-nums"] }}
          value={value}
          // Khác web: bàn phím số vẫn dán được chữ, nên chỉ giữ chữ số. Calo, gam đều là số nguyên.
          onChangeText={(t) => onChange(t.replace(/\D/g, ""))}
        />
        <Text className="absolute right-3.5 text-sm text-text-muted">{unit}</Text>
      </View>
      {error ? (
        <Text className="mt-1 text-xs font-semibold text-danger">{error}</Text>
      ) : (
        hint != null && <Text className="mt-1 text-xs text-text-muted">Gợi ý {formatNumber(hint)}</Text>
      )}
    </View>
  )
}

/** Số nguyên không âm, ô trống là chưa hợp lệ. */
function whole(text: string): number | null {
  return text === "" ? null : Number(text)
}
