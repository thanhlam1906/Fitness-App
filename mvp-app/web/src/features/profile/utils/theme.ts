/**
 * Giao diện web (người dùng chốt 12-28): Đen trắng mặc định, Tối là bộ màu cũ. Lưu trên trình duyệt vì đây
 * là ý thích theo máy, không phải dữ liệu tài khoản. index.html đọc cùng khoá này trước khi vẽ.
 */
export type Theme = "den-trang" | "toi"

const KEY = "giao-dien"

export function getTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === "toi" ? "toi" : "den-trang"
  } catch {
    return "den-trang"
  }
}

export function setTheme(theme: Theme) {
  try {
    if (theme === "toi") localStorage.setItem(KEY, "toi")
    else localStorage.removeItem(KEY)
  } catch {
    // Trình duyệt chặn lưu (chế độ riêng tư): vẫn đổi cho lần xem này.
  }
  if (theme === "toi") document.documentElement.dataset.theme = "toi"
  else delete document.documentElement.dataset.theme
}
