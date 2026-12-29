import { useState } from "react"
import { Info, Pencil } from "lucide-react"
import { Link } from "react-router"
import { SHEET_FOCUS } from "@/components/ui/sheet"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { TargetSheet } from "@/features/nutrition/components/TargetSheet"
import type { MealDay, Totals } from "@/features/nutrition/types"

const MACROS: { key: keyof Totals; label: string }[] = [
  { key: "proteinG", label: "Đạm" },
  { key: "carbG", label: "Tinh bột" },
  { key: "fatG", label: "Béo" },
]

/**
 * Hai tổng của ngày (mockup khung 1, 1b): Dự kiến cả ngày (mọi món) và Đã ăn (món đã tích), so với mức nên ăn.
 * Vượt mức thì thanh đầy, không đổi màu (spec §2: không phán xét). Người dùng góp ý UI 12-02: bỏ chữ "còn N", dòng
 * "Tính từ…" và nút "Góp ý này sai?" của mức nên ăn (ngoại lệ có chủ đích của luật nút báo sai, decisions 12-02).
 * Bấm chỗ nào trên khung cũng mở tấm sửa mức ăn (design-dinh-duong-v1 §7.2): nút phủ cả khung nằm dưới, lối "Hồ sơ"
 * nằm trên nó để vẫn bấm được riêng.
 */
export function TotalsPanel({ day }: { day: MealDay }) {
  const { planned, eaten, target } = day
  const pct = (v: number) => (target ? Math.min(100, (v / target.kcal) * 100) : 0)
  const [editing, setEditing] = useState(false)

  return (
    <section aria-label="Tổng cả ngày" className="relative rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5">
      <button
        type="button"
        aria-label="Sửa mức ăn"
        onClick={() => setEditing(true)}
        className={cn("absolute inset-0 rounded-[var(--radius-lg)]", SHEET_FOCUS)}
      >
        <span
          aria-hidden
          className="absolute top-2.5 right-2.5 grid size-[34px] place-items-center rounded-full bg-[var(--color-surface-2)] text-[var(--color-text-muted)]"
        >
          <Pencil className="size-4" />
        </span>
      </button>
      <p className="text-meta text-[var(--color-text-muted)]">Dự kiến cả ngày</p>
      <p className="mt-0.5 flex items-baseline gap-1.5">
        <b className="num text-page leading-none font-extrabold tracking-[-0.02em]">{formatNumber(planned.kcal)}</b>
        <span className="num text-title text-[var(--color-text-muted)]">
          {target ? `/ ${formatNumber(target.kcal)} calo` : "calo"}
        </span>
      </p>
      {target && (
        <div aria-hidden className="relative mt-2 h-2 overflow-hidden rounded-full bg-[var(--color-surface-2)]">
          <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-accent)] opacity-35" style={{ width: `${pct(planned.kcal)}%` }} />
          <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-accent)]" style={{ width: `${pct(eaten.kcal)}%` }} />
        </div>
      )}
      <p className="num mt-2 flex gap-3.5 text-xs text-[var(--color-text-muted)]">
        <span>Đã ăn {formatNumber(eaten.kcal)}</span>
        <span>Còn trong thực đơn {formatNumber(planned.kcal - eaten.kcal)}</span>
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {MACROS.map((m) => (
          <div key={m.key} className="rounded-[var(--radius-md)] bg-[var(--color-surface-2)] px-2.5 py-2">
            <p className="text-xs text-[var(--color-text-muted)]">{m.label}</p>
            <p className="num mt-0.5 text-title font-bold">
              {formatNumber(planned[m.key])}{" "}
              <span className="text-xs font-normal text-[var(--color-text-muted)]">
                {target ? `/ ${formatNumber(target[m.key])} g` : "g"}
              </span>
            </p>
          </div>
        ))}
      </div>
      {!target && (
        <p className="mt-2.5 flex items-start gap-2.5 rounded-[var(--radius-md)] bg-[var(--color-surface-2)] px-3 py-2.5 text-meta">
          <Info aria-hidden className="mt-[0.15em] size-[1.2em] shrink-0 text-[var(--color-accent)]" />
          <span>
            Điền chiều cao, cân nặng và năm sinh ở{" "}
            <Link to="/settings/profile" className="relative text-[var(--color-accent)] underline-offset-2 hover:underline">
              Hồ sơ
            </Link>{" "}
            để biết mức nên ăn.
          </span>
        </p>
      )}
      {/* Chỉ dựng khi mở: tấm gọi /nutrition/settings, mở Thực đơn mà không sửa mức thì khỏi tốn lượt gọi đó. */}
      {editing && <TargetSheet open onClose={() => setEditing(false)} />}
    </section>
  )
}
