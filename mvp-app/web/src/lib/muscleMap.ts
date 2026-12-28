/**
 * Từ nhóm cơ của bài (cột muscle_groups của thư viện, phần tử đầu là cơ chính) sang mảng tô trên hình người
 * MuscleMap (features/workout/utils/bodyPaths.ts). Dùng ở khối đầu màn Lịch và màn xong buổi
 * (doc/mockup-giao-dien-moi, người dùng duyệt 12-28). Mọi mức tô do code đếm, không suy đoán.
 */

/** Mã nhóm cơ → tên mảng trên hình. CARDIO và mã lạ không có mảng nên không tô. */
const MUSCLE_PARTS: Record<string, string[]> = {
  QUADS: ["quadriceps"],
  GLUTES: ["gluteal"],
  ABDUCTORS: ["gluteal"],
  HAMSTRINGS: ["hamstring"],
  CALVES: ["calves"],
  CHEST: ["chest"],
  SHOULDERS: ["deltoids"],
  TRICEPS: ["triceps"],
  BICEPS: ["biceps"],
  FOREARMS: ["forearm"],
  CORE: ["abs", "obliques"],
  UPPER_BACK: ["upper-back", "trapezius"],
  LATS: ["upper-back"],
  LOWER_BACK: ["lower-back"],
  ADDUCTORS: ["adductors"],
}

/** Tên mảng hiện trên nhãn đường chỉ. Bụng và bụng chéo cùng tên: nhãn chỉ ghi "Bụng" một lần. */
export const PART_NAMES: Record<string, string> = {
  quadriceps: "Đùi trước",
  gluteal: "Mông",
  hamstring: "Đùi sau",
  calves: "Bắp chân",
  chest: "Ngực",
  deltoids: "Vai",
  triceps: "Tay sau",
  biceps: "Tay trước",
  forearm: "Cẳng tay",
  abs: "Bụng",
  obliques: "Bụng",
  "upper-back": "Lưng xô",
  trapezius: "Cầu vai",
  "lower-back": "Lưng dưới",
  adductors: "Đùi trong",
}

export type MuscleLabel = { part: string; text: string; sub?: string }

const partsOf = (code: string) => MUSCLE_PARTS[code] ?? []

/** Mức tô của một buổi: 2 là cơ chính (nhóm đứng đầu của bài nào đó), 1 là cơ phụ. */
export function sessionLevels(exercises: { muscleGroups: string[] }[]): Record<string, number> {
  const levels: Record<string, number> = {}
  for (const ex of exercises) {
    ex.muscleGroups.forEach((code, i) => {
      for (const part of partsOf(code)) levels[part] = Math.max(levels[part] ?? 0, i === 0 ? 2 : 1)
    })
  }
  return levels
}

/** Nhãn của một buổi: mỗi cơ chính một nhãn, theo thứ tự bài. */
export function primaryLabels(exercises: { muscleGroups: string[] }[]): MuscleLabel[] {
  const parts = exercises.map((ex) => partsOf(ex.muscleGroups[0] ?? "")[0]).filter((p) => p !== undefined)
  return [...new Set(parts)].map((part) => ({ part, text: PART_NAMES[part] }))
}

/**
 * Số set mỗi mảng từ các bài đã tập. Một bài chỉ cộng một lần cho một mảng: chèo tạ ghi cả LATS lẫn
 * UPPER_BACK, cả hai rơi vào mảng lưng, cộng hai lần là đếm gấp đôi.
 */
export function setsPerPart(done: { muscleGroups: string[]; sets: number }[]): Record<string, number> {
  const sets: Record<string, number> = {}
  for (const ex of done) {
    for (const part of new Set(ex.muscleGroups.flatMap(partsOf))) sets[part] = (sets[part] ?? 0) + ex.sets
  }
  return sets
}

/**
 * Tổng set của mỗi cơ chính (mảng đầu của nhóm đứng đầu bài) qua cả chu kỳ: nhãn màn chi tiết chương trình
 * (doc/mockup-chon-chuong-trinh, duyệt 12-28). Cơ phụ không cộng để số set nói đúng phần chương trình nhắm vào.
 */
export function primarySets(exercises: { muscleGroups: string[]; sets: number }[]): Record<string, number> {
  const sets: Record<string, number> = {}
  for (const ex of exercises) {
    const part = partsOf(ex.muscleGroups[0] ?? "")[0]
    if (part) sets[part] = (sets[part] ?? 0) + ex.sets
  }
  return sets
}

/** Ba bậc đậm cho hình 7 ngày: tuần 3 buổi, mỗi bài 3 set thì cơ tập cả 3 buổi lên bậc cao nhất. */
export function heatLevels(sets: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(sets).map(([part, n]) => [part, n >= 9 ? 3 : n >= 6 ? 2 : 1]))
}

/** Nhãn ngày nghỉ: ba mảng nhiều set nhất, kèm số set. Mảng trùng tên với mảng đã lấy thì bỏ. */
export function topLabels(sets: Record<string, number>, count = 3): MuscleLabel[] {
  const seen = new Set<string>()
  const labels: MuscleLabel[] = []
  for (const [part, n] of Object.entries(sets).sort((a, b) => b[1] - a[1])) {
    const text = PART_NAMES[part]
    if (!text || seen.has(text)) continue
    seen.add(text)
    labels.push({ part, text, sub: `${n} set` })
    if (labels.length === count) break
  }
  return labels
}
