export type ExerciseImageKind = "still" | "animated"

/**
 * Ảnh bài tập do backend phát (doc/design-anh-bai-tap-v1.md §4). Công khai vì thẻ <img> không gửi được token.
 * Mobile import qua `@/lib/exerciseImage`. `version` là lần sửa bài gần nhất: có nó thì trình duyệt giữ hẳn ảnh, mở lại
 * app là thấy ngay; admin thay ảnh thì đường dẫn đổi theo. Thiếu nó thì mỗi lần mở app đều hỏi lại máy chủ từng ảnh.
 */
export function exerciseImageUrl(slug: string, kind: ExerciseImageKind, version?: string): string {
  const url = `/api/v1/exercise-images/${encodeURIComponent(slug)}/${kind}`
  return version ? `${url}?v=${encodeURIComponent(version)}` : url
}
