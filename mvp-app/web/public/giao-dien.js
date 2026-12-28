// Giao diện chọn trong Cài đặt (src/features/profile/utils/theme.ts). Đặt trước khi vẽ để không chớp trắng rồi mới
// sang Tối. Để file riêng chứ không viết thẳng trong index.html vì CSP production (security-headers.conf) chặn script inline.
try {
  if (localStorage.getItem("giao-dien") === "toi") document.documentElement.dataset.theme = "toi"
} catch {}
