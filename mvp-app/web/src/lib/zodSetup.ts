// oxlint-disable-next-line no-restricted-imports -- file duy nhất được import thẳng, xem dưới
import { z } from "zod"

// zod mặc định thử new Function("") để chọn chế độ dịch nhanh. CSP (security-headers.conf) không cho eval nên
// lần thử nào cũng ghi một vi phạm vào console, che mất vi phạm thật. Form của app nhỏ, chế độ thường là đủ.
// zod chọn chế độ ngay lúc dựng z.object ở cấp module, nên mọi schema phải lấy z từ file này thay vì từ "zod" (luật
// no-restricted-imports trong .oxlintrc.json). Không đặt ở main.tsx: người đã đăng nhập phải tải cả zod mà không dùng.
z.config({ jitless: true })

export { z }
