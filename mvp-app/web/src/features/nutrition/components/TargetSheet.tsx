import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { IconText } from "@/components/StatusViews"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { useClearTarget, useNutritionSettings, useSaveTarget } from "@/features/nutrition/api/useNutritionSettings"
import { carbOf } from "@/features/nutrition/utils/target"
import type { NutritionSettings } from "@/features/nutrition/types"

// Cùng giới hạn với NutritionTargetRequest của máy chủ.
const MAX_KCAL = 6000
const MAX_GRAMS = 500

/**
 * Tấm sửa mức ăn mỗi ngày (design-dinh-duong-v1 §7.2, mockup màn 2). Mở từ khung tổng ở tab Thực đơn và từ dòng
 * "Mức ăn mỗi ngày" trong Hồ sơ. Tinh bột là phần calo còn lại, không cho sửa.
 */
export function TargetSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useNutritionSettings()
  return (
    <Sheet open={open} onClose={onClose} label="Mức ăn mỗi ngày">
      <div className="overflow-y-auto px-5 pb-6">
        <h2 className="text-lg font-extrabold">Mức ăn mỗi ngày</h2>
        {settings.data ? (
          <TargetForm settings={settings.data} onDone={onClose} />
        ) : (
          <div role="status" aria-label="Đang tải" className="mt-4 flex flex-col gap-4">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-[74px]" />
            ))}
            <Skeleton className="h-12" />
          </div>
        )}
      </div>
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
    k == null ? null : k < minKcal ? `Tối thiểu ${formatNumber(minKcal)} calo` : k > MAX_KCAL ? `Tối đa ${formatNumber(MAX_KCAL)} calo` : null
  const gramError = (g: number | null) => (g != null && g > MAX_GRAMS ? `Tối đa ${MAX_GRAMS} g` : null)
  const carb = k != null && p != null && f != null ? carbOf(k, p, f) : null
  const over = carb != null && carb < 0
  const valid = k != null && p != null && f != null && !kcalError && !gramError(p) && !gramError(f) && !over
  const busy = save.isPending || clear.isPending
  const failed = save.error ?? clear.error

  const submit = () => k != null && p != null && f != null && save.mutate({ kcal: k, proteinG: p, fatG: f }, { onSuccess: onDone })

  return (
    // Form để Enter trong ô là lưu, như bấm nút. noValidate: lỗi đã báo dưới ô bằng tiếng Việt, không để trình duyệt
    // chặn bằng bong bóng theo ngôn ngữ của nó.
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (valid && !busy) submit()
      }}
    >
      <Field label="Calo" unit="calo" value={kcal} onChange={setKcal} hint={suggested?.kcal} error={kcalError} />
      <Field label="Đạm" unit="g" value={protein} onChange={setProtein} hint={suggested?.proteinG} error={gramError(p)} />
      <Field label="Béo" unit="g" value={fat} onChange={setFat} hint={suggested?.fatG} error={gramError(f)} />
      <div className="num mt-4 flex items-center justify-between rounded-[var(--radius-md)] bg-[var(--color-surface-2)] px-3.5 py-3 text-sm">
        <span className="text-[var(--color-text-muted)]">Tinh bột</span>
        <b className="text-base">{carb == null || over ? "—" : `${formatNumber(carb)} g`}</b>
      </div>
      {over && <p className="mt-1 text-xs font-semibold text-[var(--color-danger)]">Đạm và béo đã vượt số calo</p>}
      {failed && <IconText className="mt-3">Lưu thất bại: {failed.message}</IconText>}
      <Button type="submit" className="mt-4 w-full" disabled={!valid || busy}>
        Lưu
      </Button>
      {/* Chưa đủ hồ sơ thì không có gợi ý để về (spec §7.2). */}
      {target?.custom && suggested && (
        <Button
          type="button"
          variant="ghost"
          className="mt-1 w-full"
          disabled={busy}
          onClick={() => clear.mutate(undefined, { onSuccess: onDone })}
        >
          Về mức gợi ý
        </Button>
      )}
    </form>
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
  const id = `target-${label}`
  return (
    <div className="mt-4">
      <label htmlFor={id} className="text-meta text-[var(--color-text-muted)]">
        {label}
      </label>
      <div className="relative mt-1.5">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          aria-invalid={error != null}
          className={cn("num pr-14 text-lg font-bold")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-[var(--color-text-muted)]">
          {unit}
        </span>
      </div>
      {error ? (
        <p className="num mt-1 text-xs font-semibold text-[var(--color-danger)]">{error}</p>
      ) : (
        hint != null && <p className="num mt-1 text-xs text-[var(--color-text-muted)]">Gợi ý {formatNumber(hint)}</p>
      )}
    </div>
  )
}

/** Số nguyên không âm, ô trống hay số lẻ là chưa hợp lệ. */
function whole(text: string): number | null {
  if (text.trim() === "") return null
  const n = Number(text)
  return Number.isInteger(n) && n >= 0 ? n : null
}
