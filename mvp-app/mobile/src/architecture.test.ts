/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import resolveConfig from "tailwindcss/resolveConfig"
import tailwind from "../tailwind.config"

// Chuẩn cấu trúc doc/design-chuan-cau-truc-v1.md §7.1 — đọc file nguồn, không thêm thư viện.
// Màn nằm ở app/ (expo-router), nên feature không có pages/.
const MOBILE = path.resolve(__dirname, "..")
const FOLDERS = new Set(["components", "api", "utils", "types"])
// Đúng tên hàm của src/api/client.ts: del, postForm, uploadForm (không có delete).
const API_CALL = /\bapi\.(get|post|postForm|uploadForm|put|patch|del)\b/

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

const files = ["src", "app"]
  .flatMap((d) => walk(path.join(MOBILE, d)))
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => path.relative(MOBILE, f).split(path.sep).join("/"))
const isTest = (f: string) => /\.test\.tsx?$/.test(f)

describe("chuẩn cấu trúc", () => {
  it("file trong feature nằm trong components/ api/ utils/ types/", () => {
    expect(files.filter((f) => f.startsWith("src/features/") && !FOLDERS.has(f.split("/")[3]))).toEqual([])
  })

  it("chỉ api/ gọi server", () => {
    const wrong = files.filter(
      (f) =>
        !isTest(f) &&
        !f.startsWith("src/api/") &&
        !/^src\/features\/[^/]+\/api\//.test(f) &&
        API_CALL.test(readFileSync(path.join(MOBILE, f), "utf8")),
    )
    expect(wrong).toEqual([])
  })

  // Chờ dữ liệu thì hiện khung xám (src/components/ui/Skeleton.tsx), không hiện chữ — người dùng chốt 10-08.
  // accessibilityLabel="Đang tải" thì được: chỉ VoiceOver đọc, mắt không thấy.
  it("không hiện chữ chờ kiểu Đang tải", () => {
    const wrong = files.filter(
      (f) =>
        !isTest(f) &&
        /Đang (tải|tìm|tính|chuẩn bị|tổng kết)/.test(
          readFileSync(path.join(MOBILE, f), "utf8").replaceAll('accessibilityLabel="Đang tải"', ""),
        ),
    )
    expect(wrong).toEqual([])
  })

  // withRepeat của reanimated: khung đóng lúc đang chạy thì mã của nó sót lại mãi trong sổ của thư viện. Mở màn nhiều nét
  // vẽ (hình người ở Kết buổi) thì mỗi nét lại cập nhật hỏng từng mã sót và ghi hơn trăm dòng lỗi: đứng 6 giây (12-24).
  it("hiệu ứng lặp mãi dùng useLoop, không dùng withRepeat", () => {
    const wrong = files.filter((f) => !isTest(f) && /\bwithRepeat\(/.test(readFileSync(path.join(MOBILE, f), "utf8")))
    expect(wrong).toEqual([])
  })

  // Tailwind của app là bản 3, của web là bản 4: class chép từ web mà thang bản 3 không có (mt-4.5, size-5.5) bị bỏ
  // qua im lặng, khoảng cách thành 0. Thiếu bậc nào thì thêm vào tailwind.config.ts.
  it("mọi khoảng cách, kích thước đều có trong thang của app", () => {
    const { spacing } = (resolveConfig(tailwind as never) as unknown as { theme: { spacing: Record<string, string> } }).theme
    const wrong = files.filter((f) => f.endsWith(".tsx")).flatMap((f) =>
      [
        ...readFileSync(path.join(MOBILE, f), "utf8").matchAll(
          /(?<![\w-])-?(?:[mp][xytblr]?|[wh]|size|gap(?:-[xy])?|top|left|right|bottom|inset(?:-[xy])?)-(\d+(?:\.\d+)?)(?![\w./%])/g,
        ),
      ]
        .filter((m) => !(m[1] in spacing))
        .map((m) => `${f}: ${m[0]}`),
    )
    expect(wrong).toEqual([])
  })
})
