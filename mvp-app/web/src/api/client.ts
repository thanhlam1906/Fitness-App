import {
  clearSession,
  getAccessToken,
  getRefreshToken,
  getStoredSession,
  isAccessTokenExpired,
  setTokens,
} from "@/features/auth/utils/tokenStorage"

/**
 * concept-frontend-v1.md §5.2: đúng một chỗ gọi fetch. Không component nào
 * gọi fetch trực tiếp. Gắn Authorization từ access token đang lưu; 401 thì
 * thử refresh đúng MỘT lần rồi gọi lại, refresh cũng fail thì xoá token và
 * bắn sự kiện cho AuthContext biết để điều hướng về /login — module này
 * không import React nên không tự điều hướng được.
 */
export class ApiError extends Error {
  status: number
  detail?: string

  constructor(status: number, message: string, detail?: string) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

const LOGGED_OUT_EVENT = "fitness:logged-out"

/**
 * Backend trả body rỗng cho phần lớn lỗi do Spring Security chặn (401/403 chưa
 * vào tới controller). Không có bản đồ này thì người dùng đọc được đúng
 * `res.statusText` — "Unauthorized", "Forbidden" — tiếng Anh giữa một app
 * tiếng Việt, và không nói được phải làm gì tiếp.
 */
const STATUS_MESSAGE_VI: Record<number, string> = {
  400: "Dữ liệu gửi lên không hợp lệ.",
  401: "Phiên đăng nhập đã hết hạn. Đăng nhập lại.",
  403: "Tài khoản này không có quyền làm việc đó.",
  404: "Không tìm thấy dữ liệu.",
  409: "Dữ liệu bị trùng với thứ đã có.",
  // Cloudflare (trên 100 MB) hay nginx trả 413 bằng trang HTML, không có câu nào đọc được.
  413: "Dữ liệu gửi lên quá nặng. Bỏ bớt hoặc quay clip ngắn hơn.",
  429: "Đã dùng hết lượt cho phép, thử lại sau.",
  500: "Máy chủ gặp lỗi. Thử lại sau ít phút.",
  503: "Máy chủ đang bận. Thử lại sau ít phút.",
}

function isAuthEndpoint(path: string): boolean {
  return path.startsWith("/auth/")
}

/**
 * Gọi ngay khi có trả lời. Người dùng đăng xuất hay đổi tài khoản trong lúc chờ thì bỏ: hỏi đáp, hồ sơ của người trước
 * ghi vào bộ nhớ đệm lúc này là hiện cho người đăng nhập sau; gặp 401 mà làm mới token thì yêu cầu của người trước lại
 * được gửi bằng tài khoản người sau.
 */
function assertSameUser(userId: string | undefined): void {
  if (userId && getStoredSession()?.userId !== userId) throw new ApiError(401, STATUS_MESSAGE_VI[401])
}

let refreshInFlight: Promise<boolean> | null = null

async function tryRefresh(): Promise<boolean> {
  const userId = getStoredSession()?.userId
  const refreshToken = getRefreshToken()
  if (!refreshToken) return false

  if (!refreshInFlight) {
    refreshInFlight = withRefreshLock(async () => {
      // Tab khác đã xoay token lúc tab này chờ khoá: dùng luôn cặp mới. Gửi token cũ thì backend trả 401
      // (token đã thu hồi), và tab này xoá mất cặp mới của tab kia.
      if (getRefreshToken() !== refreshToken) return getRefreshToken() !== null
      try {
        const res = await fetch("/api/v1/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        })
        // Token trong máy đổi lúc chờ trả lời: người dùng đăng xuất (không ghi lại cặp vừa nhận, phiên không
        // được sống lại ngầm), hoặc tab khác đã xoay mà tab này thấy chậm (localStorage báo sang tab khác
        // không đồng bộ ngay; backend trả 401 cho token cũ). Dùng thứ đang có trong máy.
        if (getRefreshToken() !== refreshToken) return getRefreshToken() !== null
        if (!res.ok) return false
        const tokens = await res.json()
        setTokens(tokens.accessToken, tokens.refreshToken)
        return true
      } catch {
        return false
      }
    }).finally(() => {
      refreshInFlight = null
    })
  }
  const refreshed = await refreshInFlight
  // Người dùng đổi trong lúc chờ làm mới: dừng ở đây. Đi tiếp là gửi yêu cầu của người trước bằng token người sau, hoặc
  // (làm mới hỏng) xoá mất phiên của người sau.
  assertSameUser(userId)
  return refreshed
}

// refreshInFlight chỉ gom trong một tab. Khoá này chung mọi tab cùng origin: hai tab cùng hết hạn access
// token thì refresh lần lượt. Web Locks chỉ có trên HTTPS và localhost; mở qua http trên LAN thì chạy không khoá.
function withRefreshLock(refresh: () => Promise<boolean>): Promise<boolean> {
  return navigator.locks ? navigator.locks.request("fitness-refresh", refresh) : refresh()
}

async function request<T>(path: string, init?: RequestInit, isRetry = false, as: "json" | "blob" = "json"): Promise<T> {
  const userId = getStoredSession()?.userId
  // Token sống 15 phút nên hầu như lần mở app nào cũng gặp token cũ. Gọi rồi mới nhận 401 là ba lượt mạng nối đuôi
  // (401, làm mới, gọi lại); biết chắc đã hết hạn thì làm mới trước, còn hai. Làm mới hỏng thì đi tiếp đường 401 cũ.
  if (!isRetry && !isAuthEndpoint(path) && isAccessTokenExpired()) await tryRefresh()
  // /auth/* là endpoint ẩn danh. Gắn access token cũ vào đây thì
  // BearerTokenAuthenticationFilter của Spring chặn NGAY ở tầng xác thực, trước
  // cả khi tới rule permitAll — nên ai còn token hết hạn trong localStorage sẽ
  // không bao giờ đăng nhập lại được, và 401 đó không có body để hiện lý do.
  const accessToken = isAuthEndpoint(path) ? null : getAccessToken()
  // FormData tự đặt Content-Type kèm boundary — set tay là hỏng multipart.
  const isFormData = init?.body instanceof FormData
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init?.headers,
    },
  })
  assertSameUser(userId)

  if (res.status === 401 && !isRetry && !isAuthEndpoint(path)) {
    const refreshed = await tryRefresh()
    if (refreshed) return request<T>(path, init, true, as)
    clearSession()
    window.dispatchEvent(new Event(LOGGED_OUT_EVENT))
  }

  if (!res.ok) {
    let body: unknown
    if (res.status !== 500) {
      try {
        body = await res.json()
      } catch {
        // body rỗng hoặc không phải JSON — bỏ qua, dùng statusText
      }
    }
    throw errorFor(res.status, body, res.statusText)
  }

  if (res.status === 204) return undefined as T
  if (as === "blob") return (await res.blob()) as T
  return (await res.json()) as T
}

/** Câu lỗi cho người dùng từ mã trạng thái và body JSON nếu có. Dùng chung cho fetch và XHR gửi video. */
function errorFor(status: number, body: unknown, statusText: string): ApiError {
  let detail: string | undefined
  // 500 là lỗi chưa ai bắt: Spring đưa nguyên câu của exception (câu SQL, tên bảng, lớp Java) vào body.
  // Không đọc body để câu đó không tới tay người dùng. Câu tiếng Việt có chủ đích ở 5xx đi bằng 502, 503.
  if (status !== 500 && body !== null && typeof body === "object") {
    const fields = body as { detail?: string; message?: string; error?: string }
    detail = fields.detail ?? fields.message ?? fields.error
  }
  // 413 luôn dùng câu tiếng Việt: backend tự chặn thì body JSON mang câu tiếng Anh của Spring.
  // 5xx không có câu (nginx, Cloudflare trả trang HTML) thì nói chung là máy chủ lỗi, không hiện "Bad Gateway".
  const message =
    status === 413
      ? STATUS_MESSAGE_VI[413]
      : detail ?? STATUS_MESSAGE_VI[status] ?? (status >= 500 ? STATUS_MESSAGE_VI[500] : statusText)
  return new ApiError(status, message, detail)
}

// Cloudflare cắt request tải lên kéo dài quá khoảng 125 s (đo thật 10-23, doc/bay-trien-khai-v1.md 2.14).
const UPLOAD_TIMEOUT_MS = 120_000
const UPLOAD_TOO_SLOW = "Mạng chậm quá, video chưa gửi xong. Thử Wi-Fi hoặc quay video ngắn hơn."
const UPLOAD_LOST = "Mất kết nối khi đang gửi. Kiểm tra mạng rồi gửi lại."

export type UploadOptions = { onProgress: (fraction: number) => void; signal: AbortSignal }

/**
 * Gửi form kèm tiến độ tải lên (video chấm form). fetch không báo được tiến độ tải lên nên chỗ này dùng XHR,
 * vẫn giữ luật của request(): gắn token, 401 thì refresh một lần rồi gửi lại, lỗi ra ApiError câu tiếng Việt.
 */
async function upload<T>(path: string, form: FormData, opts: UploadOptions, isRetry = false): Promise<T> {
  const userId = getStoredSession()?.userId
  // Như request(). Ở đây còn đáng hơn: gửi bằng token hết hạn là gửi trọn video rồi mới nhận 401 và gửi lại từ đầu.
  if (!isRetry && isAccessTokenExpired()) await tryRefresh()
  return new Promise<XMLHttpRequest>((resolve, reject) => {
    // Bấm Huỷ đúng lúc đang làm mới phiên đăng nhập: lần gửi lại không được bắt đầu. Signal đã huỷ thì không bắn
    // sự kiện abort lần nữa, nên nếu gửi tiếp thì nút Huỷ thành vô dụng.
    if (opts.signal.aborted) {
      reject(new DOMException("Đã huỷ gửi", "AbortError"))
      return
    }
    const xhr = new XMLHttpRequest()
    xhr.open("POST", `/api/v1${path}`)
    const accessToken = getAccessToken()
    if (accessToken) xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`)
    xhr.responseType = "json"
    // Safari iPhone bị Cloudflare cắt giữa chừng thì không báo gì, nút đứng mãi: tự dừng trước để còn nói lý do.
    xhr.timeout = UPLOAD_TIMEOUT_MS
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress(e.loaded / e.total)
    }
    xhr.onload = () => resolve(xhr)
    xhr.ontimeout = () => reject(new ApiError(0, UPLOAD_TOO_SLOW))
    xhr.onerror = () => reject(new ApiError(0, UPLOAD_LOST))
    xhr.onabort = () => reject(new DOMException("Đã huỷ gửi", "AbortError"))
    opts.signal.addEventListener("abort", () => xhr.abort(), { once: true })
    xhr.send(form)
  }).then(async (xhr) => {
    assertSameUser(userId)
    if (xhr.status === 401 && !isRetry) {
      // Cloudflare nhận trọn video rồi mới trả 401: thanh đã 100% nhưng máy chủ chưa nhận gì. Đưa về 0 để nút Huỷ
      // (khoá ở 100%) mở lại trong lúc làm mới phiên, không thì mạng đứt lúc này là người dùng kẹt.
      opts.onProgress(0)
      if (await tryRefresh()) return upload<T>(path, form, opts, true)
      clearSession()
      window.dispatchEvent(new Event(LOGGED_OUT_EVENT))
    }
    // 524 là Cloudflare chờ quá lâu: với một lần gửi video thì là mạng tải lên chậm, không phải máy chủ hỏng.
    if (xhr.status === 524) throw new ApiError(524, UPLOAD_TOO_SLOW)
    if (xhr.status < 200 || xhr.status >= 300) throw errorFor(xhr.status, xhr.response, xhr.statusText)
    return xhr.response as T
  })
}

export function onLoggedOut(handler: () => void): () => void {
  window.addEventListener(LOGGED_OUT_EVENT, handler)
  return () => window.removeEventListener(LOGGED_OUT_EVENT, handler)
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  postForm: <T>(path: string, form: FormData) =>
    request<T>(path, { method: "POST", body: form }),
  uploadForm: <T>(path: string, form: FormData, opts: UploadOptions) => upload<T>(path, form, opts),
  // DELETE có body: xoá tài khoản phải kèm lý do (doc/design-quan-ly-user-v1.md §5).
  del: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "DELETE", ...(body === undefined ? {} : { body: JSON.stringify(body) }) }),
  /** File tải về (CSV) — vẫn đi qua đây để có Authorization và luồng refresh. */
  getBlob: (path: string) => request<Blob>(path, undefined, false, "blob"),
}
