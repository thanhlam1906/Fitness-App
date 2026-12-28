import { useLayoutEffect, useRef, useState } from "react"
import { BODY_PATHS } from "@/lib/bodyPaths"
import type { MuscleLabel } from "@/lib/muscleMap"

/**
 * Bề ngang khung vẽ theo đơn vị viewBox: hết khối nền, tràn qua lề nội dung 20px hai bên để nhãn có chỗ đứng
 * ngoài hình người. svg co giãn theo bề ngang thật của khối.
 */
const W = 390
/** Lề nội dung tính trong khung vẽ: nhãn không ra quá lề này, không sát mép màn hình (12-28). */
const PAD = 20
/** Hai hình người chồng mép nhau một chút cho gọn. */
const OVERLAP = 22
/** Bề ngang ước của một ký tự nhãn (chữ 12px, số 11px): đủ để nét chỉ bắt đầu ngay sau chữ. */
const CHAR_W = 5.6
/** Cơ có trên cả hai mặt nhưng nhìn rõ ở mặt sau. */
const BACK_FIRST = new Set(["triceps", "calves", "trapezius"])
const FILLS = {
  session: ["--muscle-0", "--muscle-1", "--muscle-2"],
  heat: ["--muscle-0", "--heat-1", "--heat-2", "--heat-3"],
}
const VIEWS = ["front", "back"] as const

type Anchor = { left: boolean; ax: number; ay: number }
/** Mép ngoài cùng của hình người (tay dang ra) bên trái và bên phải. */
type Edges = [number, number]

/**
 * Hình người mặt trước, mặt sau tô nhóm cơ, kèm đường chỉ kiểu tranh giải phẫu: tên cơ mặt trước đứng bên
 * trái, mặt sau bên phải, một nét mảnh nối tới mảng cơ. Nhãn một dòng (tên rồi số set nhạt hơn), mỗi bên xếp
 * thành cột ở giữa khoảng trống từ lề nội dung tới mép hình người (doc/mockup-chon-chuong-trinh, duyệt 12-28).
 * Khung vẽ tràn qua lề 20px hai bên: chỗ đặt phải có lề ngang 20px (px-5). Màu theo token của giao diện đang chọn.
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
  const [measured, setMeasured] = useState<{ anchors: Record<string, Anchor>; edges: Edges }>({
    anchors: {},
    edges: [PAD, W - PAD],
  })
  const fw = (height * 727) / 1280
  const x0 = (W - (2 * fw - OVERLAP)) / 2

  // Vị trí chấm phải đo trên hình đã vẽ: mảng cơ là path tự do, không có toạ độ sẵn.
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    const found: Record<string, Anchor> = {}
    const edge: Edges = [W, 0]
    for (const view of VIEWS) {
      const fig = svg.querySelector<SVGSVGElement>(`[data-view=${view}]`)
      if (!fig) return
      const left = view === "front"
      const vb = fig.viewBox.baseVal
      const k = height / vb.height
      const toX = (x: number) => fig.x.baseVal.value + (x - vb.x) * k
      for (const el of fig.querySelectorAll<SVGGraphicsElement>("[data-part]")) {
        if (typeof el.getBBox !== "function") return // môi trường test không đo được hình: bỏ nhãn
        const part = el.dataset.part!
        const b = el.getBBox()
        // Hình trước đứng trái, hình sau đứng phải: mép ngoài lấy từ đúng hình nằm phía đó.
        if (left) edge[0] = Math.min(edge[0], toX(b.x))
        else edge[1] = Math.max(edge[1], toX(b.x + b.width))
        if (homeView(part) !== view) continue
        // Chấm ở phần ngoài của mảng (cách mép ngoài 1/4 bề ngang) để nét chỉ không phải chạy vào giữa người;
        // cơ có hai bên thì lấy mảng phía có nhãn.
        const ax = toX(left ? b.x + b.width / 4 : b.x + (b.width * 3) / 4)
        const ay = (b.y + b.height / 2 - vb.y) * k
        const prev = found[part]
        if (!prev || (left ? ax < prev.ax : ax > prev.ax)) found[part] = { left, ax, ay }
      }
    }
    setMeasured({ anchors: found, edges: edge })
  }, [height])

  const placed = place(labels, measured.anchors, measured.edges, height)
  const fills = FILLS[palette]

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${W} ${height}`}
      role="img"
      aria-label={labels.map((l) => (l.sub ? `${l.text} ${l.sub}` : l.text)).join(", ")}
      className="-mx-5 block h-auto w-[calc(100%+2.5rem)] max-w-none overflow-visible"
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
      {placed.map((p) => (
        <g key={p.part}>
          <line x1={p.lx} y1={p.ly} x2={p.ax} y2={p.ay} strokeWidth={1} className="stroke-[var(--hero-fg)] [stroke-opacity:0.55]" />
          <circle cx={p.ax} cy={p.ay} r={3} strokeWidth={1.5} className="fill-[var(--muscle-dot)] stroke-[var(--hero-bg)]" />
          {/* Viền màu nền quanh chữ: nét chỉ hay chấm có chạm chữ thì chữ vẫn đọc được. */}
          <text x={p.cx} y={p.ly + 4} textAnchor="middle" className={`${HALO} fill-[var(--hero-fg)] text-xs font-semibold`}>
            {p.text}
            {p.sub && (
              <tspan dx={4} className="num fill-[var(--hero-muted)] text-2xs font-medium">
                {p.sub}
              </tspan>
            )}
          </text>
        </g>
      ))}
    </svg>
  )
}

const HALO = "[paint-order:stroke] stroke-[var(--hero-bg)] [stroke-width:4px] [stroke-linejoin:round]"

function homeView(part: string): (typeof VIEWS)[number] {
  return BODY_PATHS.front.p[part] && !BACK_FIRST.has(part) ? "front" : "back"
}

/**
 * Nhãn đứng ngang chấm; hai nhãn cùng bên quá sát thì đẩy nhãn dưới xuống. Tâm cột nhãn ở giữa khoảng trống từ lề
 * nội dung tới mép hình người, nét chỉ đi từ đầu chữ phía hình người tới chấm. Bề ngang chữ ước theo số ký tự.
 */
function place(labels: MuscleLabel[], anchors: Record<string, Anchor>, edges: Edges, height: number) {
  const items = labels.flatMap((l) => (anchors[l.part] ? [{ ...l, ...anchors[l.part], ly: 0, lx: 0, cx: 0 }] : []))
  for (const left of [true, false]) {
    let prev = -Infinity
    for (const it of items.filter((i) => i.left === left).sort((a, b) => a.ay - b.ay)) {
      it.ly = Math.min(Math.max(it.ay, prev + 22, 8), height - 8)
      prev = it.ly
    }
  }
  for (const it of items) {
    it.cx = it.left ? (PAD + edges[0]) / 2 : (edges[1] + W - PAD) / 2
    const half = ((it.text.length + (it.sub ? it.sub.length + 1 : 0)) * CHAR_W) / 2 + 4
    it.lx = it.left ? it.cx + half : it.cx - half
  }
  return items
}
