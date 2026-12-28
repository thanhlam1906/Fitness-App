import { useLayoutEffect, useRef, useState } from "react"
import { BODY_PATHS } from "@/lib/bodyPaths"
import type { MuscleLabel } from "@/lib/muscleMap"

/** Bề ngang khung vẽ theo đơn vị viewBox; svg co giãn theo bề ngang thật của cột. */
const W = 350
/** Hai hình người chồng mép nhau một chút cho gọn. */
const OVERLAP = 10
/** Nét chỉ dài cố định tính từ chấm (người dùng chê nét chạy từ mép khung vào là dài, 12-28). */
const NET = 16
/** Cơ có trên cả hai mặt nhưng nhìn rõ ở mặt sau. */
const BACK_FIRST = new Set(["triceps", "calves", "trapezius"])
const FILLS = {
  session: ["--muscle-0", "--muscle-1", "--muscle-2"],
  heat: ["--muscle-0", "--heat-1", "--heat-2", "--heat-3"],
}
const VIEWS = ["front", "back"] as const

type Anchor = { left: boolean; ax: number; ay: number }

/**
 * Hình người mặt trước, mặt sau tô nhóm cơ, kèm đường chỉ kiểu tranh giải phẫu: tên cơ mặt trước đứng bên
 * trái, mặt sau bên phải, một nét mảnh nối tới mảng cơ (doc/mockup-giao-dien-moi, duyệt 12-28). Màu theo
 * token của giao diện đang chọn.
 */
export function MuscleMap({
  levels,
  palette,
  labels,
  height,
}: {
  /** Mảng trên hình → mức tô (0 là không tô). */
  levels: Record<string, number>
  palette: keyof typeof FILLS
  labels: MuscleLabel[]
  height: number
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [anchors, setAnchors] = useState<Record<string, Anchor>>({})
  const fw = (height * 727) / 1280
  const x0 = (W - (2 * fw - OVERLAP)) / 2

  // Vị trí chấm phải đo trên hình đã vẽ: mảng cơ là path tự do, không có toạ độ sẵn.
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    const found: Record<string, Anchor> = {}
    for (const view of VIEWS) {
      const fig = svg.querySelector<SVGSVGElement>(`[data-view=${view}]`)
      if (!fig) return
      const left = view === "front"
      const vb = fig.viewBox.baseVal
      const k = height / vb.height
      for (const el of fig.querySelectorAll<SVGGraphicsElement>("[data-part]")) {
        if (typeof el.getBBox !== "function") return // môi trường test không đo được hình: bỏ nhãn
        const part = el.dataset.part!
        if (homeView(part) !== view) continue
        const b = el.getBBox()
        // Chấm ở phần ngoài của mảng (cách mép ngoài 1/4 bề ngang) để nét chỉ không phải chạy vào giữa người;
        // cơ có hai bên thì lấy mảng phía có nhãn.
        const cx = left ? b.x + b.width / 4 : b.x + (b.width * 3) / 4
        const ax = fig.x.baseVal.value + (cx - vb.x) * k
        const ay = (b.y + b.height / 2 - vb.y) * k
        const prev = found[part]
        if (!prev || (left ? ax < prev.ax : ax > prev.ax)) found[part] = { left, ax, ay }
      }
    }
    setAnchors(found)
  }, [height])

  const placed = place(labels, anchors, height)
  const fills = FILLS[palette]

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${W} ${height}`}
      role="img"
      aria-label={labels.map((l) => (l.sub ? `${l.text} ${l.sub}` : l.text)).join(", ")}
      className="block h-auto w-full overflow-visible"
    >
      {VIEWS.map((view, i) => (
        <svg
          key={view}
          data-view={view}
          x={x0 + i * (fw - OVERLAP)}
          width={fw}
          height={height}
          viewBox={BODY_PATHS[view].vb}
          strokeWidth={5}
          strokeLinejoin="round"
          className="stroke-[var(--hero-bg)]"
        >
          {Object.entries(BODY_PATHS[view].p).map(([part, ds]) =>
            ds.map((d, j) => (
              <path key={`${part}-${j}`} data-part={part} d={d} style={{ fill: `var(${fills[levels[part] ?? 0]})` }} />
            )),
          )}
        </svg>
      ))}
      {placed.map((p) => {
        const x = p.left ? p.lx - 5 : p.lx + 5
        const anchor = p.left ? "end" : "start"
        return (
          <g key={p.part}>
            <line x1={p.lx} y1={p.ly} x2={p.ax} y2={p.ay} strokeWidth={1} className="stroke-[var(--hero-fg)] [stroke-opacity:0.55]" />
            <circle cx={p.ax} cy={p.ay} r={3} strokeWidth={1.5} className="fill-[var(--muscle-dot)] stroke-[var(--hero-bg)]" />
            {/* Tên đứng sát hình nên có khi đè lên cánh tay: viền màu nền quanh chữ giữ chữ đọc được. */}
            <text x={x} y={p.ly + 4.5} textAnchor={anchor} className={`${HALO} fill-[var(--hero-fg)] text-meta font-semibold`}>
              {p.text}
            </text>
            {p.sub && (
              <text x={x} y={p.ly + 21} textAnchor={anchor} className={`${HALO} num fill-[var(--hero-muted)] text-xs font-medium`}>
                {p.sub}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

const HALO = "[paint-order:stroke] stroke-[var(--hero-bg)] [stroke-width:4px] [stroke-linejoin:round]"

function homeView(part: string): (typeof VIEWS)[number] {
  return BODY_PATHS.front.p[part] && !BACK_FIRST.has(part) ? "front" : "back"
}

/**
 * Nhãn đứng ngang chấm, nét chỉ dài NET. Hai nhãn cùng bên quá sát thì đẩy nhãn dưới xuống. Tên dài tràn khỏi
 * khung thì kéo nét dài ra; bề ngang chữ ước theo số ký tự vì chỉ dùng để giữ chữ trong khung.
 */
function place(labels: MuscleLabel[], anchors: Record<string, Anchor>, height: number) {
  const items = labels.flatMap((l) => (anchors[l.part] ? [{ ...l, ...anchors[l.part], ly: 0, lx: 0 }] : []))
  for (const left of [true, false]) {
    let prev = -Infinity
    for (const it of items.filter((i) => i.left === left).sort((a, b) => a.ay - b.ay)) {
      it.ly = Math.min(Math.max(it.ay, prev + (it.sub ? 38 : 24), 10), height - (it.sub ? 20 : 6))
      prev = it.ly
    }
  }
  for (const it of items) {
    const tw = Math.max(it.text.length, it.sub?.length ?? 0) * 7.5
    it.lx = it.left ? Math.max(it.ax - NET, tw + 5) : Math.min(it.ax + NET, W - tw - 5)
  }
  return items
}
