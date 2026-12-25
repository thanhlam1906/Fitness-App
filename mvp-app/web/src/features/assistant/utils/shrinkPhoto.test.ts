import { afterEach, describe, expect, it, vi } from "vitest"
import { shrinkPhoto } from "./shrinkPhoto"

const photo = new File(["ảnh chụp 5 MB"], "pho.jpg", { type: "image/jpeg" })
const small = new Blob(["ảnh nhỏ"], { type: "image/jpeg" })

/** jsdom không vẽ được canvas: canvas giả chỉ nhớ cỡ rồi trả ảnh nhỏ. */
function fakeCanvas(result: Blob | null = small) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ fillRect: vi.fn(), drawImage: vi.fn() }),
    toBlob: (done: (b: Blob | null) => void) => done(result),
  }
  vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLCanvasElement)
  return canvas
}
const bitmap = (width: number, height: number) => vi.stubGlobal("createImageBitmap", async () => ({ width, height }))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("shrinkPhoto", () => {
  it("ảnh chụp to: cạnh dài còn 768, giữ tỉ lệ; ảnh vốn nhỏ thì giữ cỡ", async () => {
    const canvas = fakeCanvas()

    bitmap(3024, 4032)
    expect(await shrinkPhoto(photo)).toBe(small)
    expect([canvas.width, canvas.height]).toEqual([576, 768])

    bitmap(400, 300)
    await shrinkPhoto(photo)
    expect([canvas.width, canvas.height]).toEqual([400, 300])
  })

  it("trình duyệt không đọc được ảnh, hay không xuất được ảnh nhỏ: gửi nguyên bản", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("không giải mã được")
    })
    expect(await shrinkPhoto(photo)).toBe(photo)

    bitmap(4000, 3000)
    fakeCanvas(null)
    expect(await shrinkPhoto(photo)).toBe(photo)
  })
})
