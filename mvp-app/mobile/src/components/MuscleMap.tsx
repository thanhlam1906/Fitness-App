import { memo } from "react"
import { View } from "react-native"
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg"
import { BODY_PATHS } from "@/lib/bodyPaths"
import type { MuscleLabel } from "@/lib/muscleMap"
import { pathBox, type Box } from "~/lib/pathBox"
import { useColors } from "~/lib/theme"
import type { Colors } from "~/theme"

/**
 * Bản mobile của components/MuscleMap.tsx web, cùng số đo và cách đặt nhãn (doc/mockup-chon-chuong-trinh, duyệt
 * 12-28). Khác web: vị trí mảng cơ tính sẵn từ đường vẽ (pathBox) vì React Native không có getBBox(); viền chữ vẽ
 * bằng một lớp chữ có nét nằm dưới vì react-native-svg không có paint-order.
 */
const W = 390
const PAD = 20
const OVERLAP = 22
const CHAR_W = 5.6
const BACK_FIRST = new Set(["triceps", "calves", "trapezius"])
const FILLS: Record<"session" | "heat", (keyof Colors)[]> = {
  session: ["muscle-0", "muscle-1", "muscle-2"],
  heat: ["muscle-0", "heat-1", "heat-2", "heat-3"],
}
const VIEWS = ["front", "back"] as const

// Các nét của một mảng gộp thành một đường: 167 phần tử SVG còn 37, vẽ nhanh hơn mà hình không đổi (cùng màu, cùng viền).
const MERGED = Object.fromEntries(
  VIEWS.map((view) => [view, Object.entries(BODY_PATHS[view].p).map(([part, ds]) => [part, ds.join(" ")] as const)]),
) as Record<(typeof VIEWS)[number], (readonly [string, string])[]>

type Anchor = { left: boolean; ax: number; ay: number }
type Edges = [number, number]

// Khung bao của mọi mảng, theo đơn vị của hình: tính một lần khi nạp file (khoảng 600 đường vẽ).
const BOXES = Object.fromEntries(
  VIEWS.map((view) => {
    const [vx, vy, , vh] = BODY_PATHS[view].vb.split(" ").map(Number)
    const parts = Object.entries(BODY_PATHS[view].p).map(([part, ds]) => [part, ds.map(pathBox)] as const)
    return [view, { vx, vy, vh, parts }]
  }),
) as Record<(typeof VIEWS)[number], { vx: number; vy: number; vh: number; parts: (readonly [string, Box[]])[] }>

function homeView(part: string): (typeof VIEWS)[number] {
  return BODY_PATHS.front.p[part] && !BACK_FIRST.has(part) ? "front" : "back"
}

/** Vị trí chấm của mỗi mảng và mép ngoài của hai hình ở chiều cao này, như phần đo trong useLayoutEffect của web. */
function measure(height: number, x0: number, fw: number) {
  const anchors: Record<string, Anchor> = {}
  const edges: Edges = [W, 0]
  VIEWS.forEach((view, i) => {
    const { vx, vy, vh, parts } = BOXES[view]
    const left = view === "front"
    const k = height / vh
    const figX = x0 + i * (fw - OVERLAP)
    const toX = (x: number) => figX + (x - vx) * k
    for (const [part, boxes] of parts) {
      for (const b of boxes) {
        if (left) edges[0] = Math.min(edges[0], toX(b.x))
        else edges[1] = Math.max(edges[1], toX(b.x + b.w))
        if (homeView(part) !== view) continue
        const ax = toX(left ? b.x + b.w / 4 : b.x + (b.w * 3) / 4)
        const ay = (b.y + b.h / 2 - vy) * k
        const prev = anchors[part]
        if (!prev || (left ? ax < prev.ax : ax > prev.ax)) anchors[part] = { left, ax, ay }
      }
    }
  })
  return { anchors, edges }
}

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

type Props = {
  levels: Record<string, number>
  palette: keyof typeof FILLS
  labels: MuscleLabel[]
  height: number
}

/** Nơi gọi tính levels, labels mới mỗi lần vẽ: so theo nội dung, không theo tham chiếu, thì memo mới có tác dụng. */
const sameMap = (a: Props, b: Props) =>
  a.palette === b.palette &&
  a.height === b.height &&
  JSON.stringify([a.levels, a.labels]) === JSON.stringify([b.levels, b.labels])

/**
 * Hình người mặt trước, mặt sau tô nhóm cơ kèm đường chỉ. Khung vẽ tràn qua lề 20px hai bên (chỗ đặt phải có lề
 * ngang 20px như web). memo: hình hơn 160 mảng, màn cha vẽ lại vì việc khác (đổi buổi, mở khung) thì không vẽ lại hình.
 */
export const MuscleMap = memo(function MuscleMap({ levels, palette, labels, height }: Props) {
  const colors = useColors()
  const fw = (height * 727) / 1280
  const x0 = (W - (2 * fw - OVERLAP)) / 2
  const { anchors, edges } = measure(height, x0, fw)
  const placed = place(labels, anchors, edges, height)
  const fills = FILLS[palette]

  return (
    <View
      className="-mx-5"
      accessible
      accessibilityRole="image"
      accessibilityLabel={labels.map((l) => (l.sub ? `${l.text} ${l.sub}` : l.text)).join(", ")}
    >
      <Svg width="100%" style={{ aspectRatio: W / height }} viewBox={`0 0 ${W} ${height}`}>
        {VIEWS.map((view, i) => {
          const { vx, vy, vh } = BOXES[view]
          const k = height / vh
          return (
            <G
              key={view}
              transform={`translate(${x0 + i * (fw - OVERLAP) - vx * k} ${-vy * k}) scale(${k})`}
              stroke={colors["hero-bg"]}
              strokeWidth={5}
              strokeLinejoin="round"
            >
              {MERGED[view].map(([part, d]) => (
                <Path key={part} d={d} fill={colors[fills[levels[part] ?? 0]]} />
              ))}
            </G>
          )
        })}
        {placed.map((p) => {
          // Khác web: tên và số set là hai chữ riêng, neo hai phía một điểm chia. react-native-svg đặt tspan có dx
          // lệch (ra "Vai3 set", "Lưng xô     3 set"); điểm chia tính bằng CHAR_W như place() nên cụm chữ vẫn ở giữa.
          const split = p.cx + ((p.text.length - (p.sub ? p.sub.length + 1 : 0)) * CHAR_W) / 2
          return (
            <G key={p.part}>
              <Line x1={p.lx} y1={p.ly} x2={p.ax} y2={p.ay} stroke={colors["hero-fg"]} strokeOpacity={0.55} strokeWidth={1} />
              <Circle cx={p.ax} cy={p.ay} r={3} fill={colors["muscle-dot"]} stroke={colors["hero-bg"]} strokeWidth={1.5} />
              {[true, false].map((halo) => {
                const ink = halo ? { stroke: colors["hero-bg"], strokeWidth: 4, strokeLinejoin: "round" as const } : {}
                return (
                  <G key={String(halo)}>
                    <SvgText
                      x={p.sub ? split : p.cx}
                      y={p.ly + 4}
                      textAnchor={p.sub ? "end" : "middle"}
                      fontSize={12}
                      fontWeight="600"
                      fill={colors["hero-fg"]}
                      {...ink}
                    >
                      {p.text}
                    </SvgText>
                    {p.sub && (
                      <SvgText x={split + 4} y={p.ly + 4} fontSize={11} fontWeight="500" fill={colors["hero-muted"]} {...ink}>
                        {p.sub}
                      </SvgText>
                    )}
                  </G>
                )
              })}
            </G>
          )
        })}
      </Svg>
    </View>
  )
}, sameMap)
