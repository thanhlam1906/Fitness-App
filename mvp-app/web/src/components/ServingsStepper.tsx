import { Minus, Plus } from "lucide-react"
import { cn } from "@/lib/cn"
import { formatServings } from "@/lib/food"

export const MIN_SERVINGS = 0.5
export const MAX_SERVINGS = 10

/** Khẩu phần bước 0,5 trong 0,5–10, cùng giới hạn với server (design-thuc-don-v1 §7.1). */
export function ServingsStepper({
  value,
  onChange,
  size = "lg",
}: {
  value: number
  onChange: (value: number) => void
  size?: "lg" | "sm"
}) {
  const step = (dir: 1 | -1) => onChange(Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, value + dir * 0.5)))
  const btn = cn(
    "grid place-items-center rounded-full bg-[var(--color-surface-2)] disabled:opacity-40",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]",
    size === "lg" ? "size-11" : "size-7",
  )
  return (
    <div className={cn("flex items-center justify-center", size === "lg" ? "gap-5" : "gap-1.5")}>
      <button type="button" aria-label="Bớt nửa khẩu phần" className={btn} disabled={value <= MIN_SERVINGS} onClick={() => step(-1)}>
        <Minus aria-hidden className={size === "lg" ? "size-5" : "size-3.5"} />
      </button>
      <span
        aria-live="polite"
        className={cn("num text-center font-extrabold", size === "lg" ? "min-w-16 text-2xl" : "min-w-6 text-sm")}
      >
        {formatServings(value)}
      </span>
      <button type="button" aria-label="Thêm nửa khẩu phần" className={btn} disabled={value >= MAX_SERVINGS} onClick={() => step(1)}>
        <Plus aria-hidden className={size === "lg" ? "size-5" : "size-3.5"} />
      </button>
    </div>
  )
}
