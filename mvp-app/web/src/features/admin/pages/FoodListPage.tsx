import { useState, type ReactNode } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { IconText } from "@/components/StatusViews"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ListRowsSkeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/cn"
import { formatNumber } from "@/lib/format"
import { filterFoods } from "@/lib/food"
import { useAdminFoods, useDeleteFood, useSaveFood } from "@/features/admin/api/useAdminFoods"
import { AdminHeader } from "@/features/admin/components/AdminShell"
import {
  FOOD_KINDS,
  foodSchema,
  type AdminFood,
  type FoodFormInput,
  type FoodFormValues,
} from "@/features/admin/types/foodSchema"

const EMPTY: FoodFormInput = {
  nameVi: "",
  portionLabel: "",
  kcal: "",
  proteinG: "",
  carbG: "",
  fatG: "",
  source: "",
  kind: "",
  ingredients: "",
}

/**
 * Admin quản lý danh sách món (design-thuc-don-v1 §5.3, mockup doc/mockup-thuc-don khung 4). Danh sách bên trái, form
 * bên phải; xoá là ẩn khỏi người tập, thực đơn cũ vẫn giữ số đã chụp. Chỉ dùng trên máy tính (decisions 10-15).
 */
export function FoodListPage() {
  const foods = useAdminFoods()
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<AdminFood | null>(null)
  const rows = foods.data ? filterFoods(foods.data, query) : []

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex w-[290px] flex-none flex-col border-r border-[var(--color-border)]">
        <div className="border-b border-[var(--color-border)] p-4">
          <input
            type="search"
            aria-label="Tìm món"
            placeholder="Tìm theo tên"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-9 w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-meta outline-none focus:border-[var(--color-accent)]"
          />
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {foods.isLoading && <ListRowsSkeleton count={8} />}
          {foods.isError && <IconText className="p-4">{foods.error.message}</IconText>}
          {rows.map((f) => {
            const active = f.id === selected?.id
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelected(f)}
                className={cn(
                  "block w-full border-t border-[var(--color-surface-2)] px-4 py-2.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)]",
                  active
                    ? "border-l-[3px] border-l-[var(--color-accent)] bg-[var(--color-surface-2)] pl-[13px]"
                    : "hover:bg-[var(--color-surface)]",
                )}
              >
                <div className={cn("truncate text-sm", active && "font-bold", !f.active && "text-[var(--color-text-muted)]")}>
                  {f.active ? f.nameVi : `${f.nameVi} (đã xoá)`}
                </div>
                {/* Đạm, tinh bột, béo đã có ở khung sửa món bên cạnh: danh sách chỉ giữ khẩu phần và calo. */}
                <div className="num mt-px flex gap-2.5 truncate text-2xs text-[var(--color-text-muted)]">
                  <span>{f.portionLabel}</span>
                  <span>{formatNumber(f.kcal)} calo</span>
                </div>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="border-t border-[var(--color-border)] px-4 py-3 text-left text-sm text-[var(--color-accent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          + Thêm món
        </button>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminHeader group="Thực đơn" title={selected ? selected.nameVi : "Thêm món"} />
        {/* key: chọn món khác thì form dựng lại với giá trị của món đó. */}
        <FoodForm key={selected?.id ?? "new"} food={selected} onSaved={setSelected} />
      </div>
    </div>
  )
}

function FoodForm({ food, onSaved }: { food: AdminFood | null; onSaved: (food: AdminFood | null) => void }) {
  const save = useSaveFood()
  const remove = useDeleteFood()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FoodFormInput, unknown, FoodFormValues>({
    resolver: zodResolver(foodSchema),
    defaultValues: food
      ? {
          nameVi: food.nameVi,
          portionLabel: food.portionLabel,
          kcal: food.kcal,
          proteinG: food.proteinG,
          carbG: food.carbG,
          fatG: food.fatG,
          source: food.source,
          kind: food.kind,
          ingredients: food.ingredients,
        }
      : EMPTY,
  })
  const error = save.error ?? remove.error

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => save.mutate({ id: food?.id ?? null, values }, { onSuccess: onSaved }))}
      className="max-w-[560px] space-y-3.5 overflow-auto px-7 py-5"
    >
      <Field label="Tên món" error={errors.nameVi?.message}>
        {(id) => <Input id={id} {...register("nameVi")} aria-invalid={!!errors.nameVi} />}
      </Field>
      <Field label="Một khẩu phần là" error={errors.portionLabel?.message} help="Người tập chọn theo bội số của khẩu phần này (0,5; 1; 1,5…).">
        {(id) => <Input id={id} placeholder="1 tô, 1 đĩa, 1 ly 500 ml" {...register("portionLabel")} aria-invalid={!!errors.portionLabel} />}
      </Field>
      <Field label="Loại món" error={errors.kind?.message}>
        {(id) => (
          <select
            id={id}
            {...register("kind")}
            aria-invalid={!!errors.kind}
            className="h-12 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 text-base text-[var(--color-text)] focus:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] aria-invalid:border-[var(--color-danger)]"
          >
            <option value="" disabled>
              Chọn loại
            </option>
            {FOOD_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        label="Nguyên liệu"
        error={errors.ingredients?.message}
        help="Trợ lý không chọn món có nguyên liệu người tập dị ứng hay không ăn."
      >
        {(id) => <Input id={id} placeholder="thịt heo, tôm, trứng" {...register("ingredients")} aria-invalid={!!errors.ingredients} />}
      </Field>
      <div className="grid grid-cols-4 items-end gap-2.5">
        {(
          [
            ["kcal", "Calo"],
            ["proteinG", "Đạm (g)"],
            ["carbG", "Tinh bột (g)"],
            ["fatG", "Béo (g)"],
          ] as const
        ).map(([name, label]) => (
          <Field key={name} label={label} error={errors[name]?.message}>
            {(id) => (
              <Input id={id} type="number" inputMode="decimal" step="0.1" min="0" className="num" {...register(name)} aria-invalid={!!errors[name]} />
            )}
          </Field>
        ))}
      </div>
      <Field
        label="Nguồn số liệu"
        error={errors.source?.message}
        help="Bắt buộc. Sửa số món đã có trong thực đơn người tập thì ngày cũ của họ vẫn giữ số cũ."
      >
        {(id) => <Input id={id} placeholder="Đường dẫn trang lấy số" {...register("source")} aria-invalid={!!errors.source} />}
      </Field>
      {error && <IconText>{error.message}</IconText>}
      <div className="flex gap-2.5 pt-1">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </Button>
        {food?.active && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={remove.isPending}
            onClick={() => remove.mutate(food.id, { onSuccess: () => onSaved(null) })}
          >
            Xoá món
          </Button>
        )}
      </div>
    </form>
  )
}

function Field({
  label,
  error,
  help,
  children,
}: {
  label: string
  error?: string
  help?: string
  children: (id: string) => ReactNode
}) {
  const id = `food-${label}`
  return (
    <div>
      <label htmlFor={id} className="text-xs font-semibold text-[var(--color-text-muted)]">
        {label}
      </label>
      <div className="mt-1.5">{children(id)}</div>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-[var(--color-danger)]">
          {error}
        </p>
      ) : (
        help && <p className="mt-1 text-xs text-[var(--color-text-muted)]">{help}</p>
      )}
    </div>
  )
}
