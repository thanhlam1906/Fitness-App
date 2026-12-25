/** Bằng FoodPhotoService.MAX_EDGE: server cũng thu về cỡ này rồi mới đưa cho AI, gửi to hơn chỉ tốn thời gian tải lên. */
const MAX_EDGE = 768

/**
 * Thu nhỏ ảnh món ăn ngay trên máy: ảnh chụp 3–8 MB còn khoảng 100–200 KB, gửi bằng 4G nhanh hơn vài chục lần. Vẽ lại
 * cũng bỏ toạ độ GPS trong ảnh trước khi nó rời máy. Trình duyệt không đọc được ảnh thì gửi nguyên bản, server tự báo lỗi.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const g = canvas.getContext("2d")!
    // Nền trắng: PNG trong suốt mà đổi sang JPEG thì phần trong suốt thành đen.
    g.fillStyle = "#fff"
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.imageSmoothingQuality = "high"
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve) => canvas.toBlob((small) => resolve(small ?? file), "image/jpeg", 0.9))
  } catch {
    return file
  }
}
