export type Box = { x: number; y: number; w: number; h: number }

const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i
const PARAMS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }

/**
 * Khung bao của một đường vẽ SVG, thay cho getBBox() của trình duyệt mà React Native không có: MuscleMap cần vị
 * trí từng mảng cơ để đặt chấm và nhãn. Lấy cả điểm điều khiển của đường cong nên khung có thể rộng hơn hình thật
 * một chút; cung tròn chỉ lấy hai đầu (cung trong hình người đều nhỏ). Đủ cho việc đặt nhãn.
 */
export function pathBox(d: string): Box {
  let i = 0
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++
  }
  const num = () => {
    skip()
    const m = NUM.exec(d.slice(i))
    if (!m) throw new Error(`Đường vẽ hỏng ở ký tự ${i}`)
    i += m[0].length
    return Number(m[0])
  }
  // Cờ của cung là một chữ số đứng liền, "01.94" là cờ 0, cờ 1 rồi số .94.
  const flag = () => {
    skip()
    return Number(d[i++])
  }

  let cmd = ""
  while (true) {
    skip()
    if (i >= d.length) break
    if (/[a-z]/i.test(d[i])) cmd = d[i++]
    const lower = cmd.toLowerCase()
    const rel = cmd === lower
    const bx = rel ? cx : 0
    const by = rel ? cy : 0
    if (lower === "z") {
      cx = sx
      cy = sy
      continue
    }
    if (!(lower in PARAMS)) throw new Error(`Lệnh vẽ lạ: ${cmd}`)
    if (lower === "h") {
      cx = bx + num()
    } else if (lower === "v") {
      cy = by + num()
    } else if (lower === "a") {
      num()
      num()
      num()
      flag()
      flag()
      cx = bx + num()
      cy = by + num()
    } else {
      const n = PARAMS[lower]
      // Mọi điểm điều khiển và điểm cuối đều tính từ cùng điểm đầu của lệnh.
      for (let k = 0; k < n; k += 2) {
        const x = bx + num()
        const y = by + num()
        add(x, y)
        cx = x
        cy = y
      }
      if (lower === "m") {
        sx = cx
        sy = cy
        // Số đứng sau m là các lệnh l nối tiếp.
        cmd = rel ? "l" : "L"
      }
    }
    add(cx, cy)
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
