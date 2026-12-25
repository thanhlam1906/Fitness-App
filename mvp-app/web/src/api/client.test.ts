import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { api, ApiError } from "./client"

const STATUS_TEXT: Record<number, string> = {
  401: "Unauthorized",
  403: "Forbidden",
  418: "I'm a teapot",
  502: "Bad Gateway",
}

/**
 * jsdom ở cấu hình này không dựng được `Response` lẫn `localStorage`, nên stub
 * đúng những gì client đụng tới. Body rỗng thì `json()` ném — giống trình duyệt.
 */
function respondWith(status: number, body?: unknown) {
  const fetchMock = vi.fn(async (_input: string, _init?: RequestInit) => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: STATUS_TEXT[status] ?? "",
    json: async () => {
      if (body === undefined) throw new SyntaxError("Unexpected end of JSON input")
      return body
    },
  }))
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

function storeTokens(accessToken: string | null) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (key === "fitness.accessToken" ? accessToken : null),
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
  })
}

/** Header Authorization của lần gọi fetch thứ `index`. */
function authHeaderOf(fetchMock: ReturnType<typeof respondWith>, index = 0): string | undefined {
  const init = fetchMock.mock.calls[index]?.[1]
  return (init?.headers as Record<string, string> | undefined)?.Authorization
}

beforeEach(() => storeTokens(null))
afterEach(() => vi.unstubAllGlobals())

/**
 * Spring dựng `BearerTokenAuthenticationFilter` TRƯỚC tầng phân quyền: hễ có
 * header Bearer hỏng là 401 ngay, kể cả với endpoint permitAll như /auth/login.
 * Nên ai còn token hết hạn trong localStorage mà client vẫn gắn vào request
 * đăng nhập thì bị khoá ngoài vĩnh viễn — chỉ thoát ra bằng cách tự xoá
 * localStorage. Đây là bug đã gặp thật, không phải phòng xa.
 */
describe("api client — gắn Authorization", () => {
  it("KHÔNG gắn token vào /auth/login dù localStorage còn token", async () => {
    storeTokens("token-cu-het-han")
    const fetchMock = respondWith(200, { accessToken: "moi" })

    await api.post("/auth/login", { email: "a@b.c", password: "x" })

    expect(authHeaderOf(fetchMock)).toBeUndefined()
  })

  it("KHÔNG gắn token vào /auth/register và /auth/refresh", async () => {
    storeTokens("token-cu-het-han")
    const fetchMock = respondWith(200, {})

    await api.post("/auth/register", {})
    await api.post("/auth/refresh", {})

    expect(authHeaderOf(fetchMock, 0)).toBeUndefined()
    expect(authHeaderOf(fetchMock, 1)).toBeUndefined()
  })

  it("VẪN gắn token vào endpoint thường", async () => {
    storeTokens("token-con-han")
    const fetchMock = respondWith(200, {})

    await api.get("/schedule")

    expect(authHeaderOf(fetchMock)).toBe("Bearer token-con-han")
  })
})

/** Gọi một endpoint /auth/ (bỏ qua nhánh thử refresh) và trả về lỗi đã ném. */
async function failedRequest(status: number, body?: unknown): Promise<ApiError> {
  respondWith(status, body)
  try {
    await api.post("/auth/login", {})
  } catch (e) {
    if (e instanceof ApiError) return e
    throw e
  }
  throw new Error(`request lẽ ra phải ném ApiError cho status ${status}`)
}

/**
 * Spring Security chặn ở filter thì trả 401/403 với body RỖNG — không có
 * `message` nào để hiện. Trước khi sửa, người dùng đọc được chữ "Unauthorized"
 * giữa một app tiếng Việt và không biết phải làm gì tiếp.
 */
describe("api client — thông báo lỗi", () => {
  it("401 body rỗng nói tiếng Việt, không phải statusText", async () => {
    const error = await failedRequest(401)

    expect(error.status).toBe(401)
    expect(error.message).toContain("Phiên đăng nhập đã hết hạn")
    expect(error.message).not.toContain("Unauthorized")
  })

  it("403 body rỗng nói rõ là thiếu quyền", async () => {
    const error = await failedRequest(403)

    expect(error.message).toContain("không có quyền")
  })

  it("message của backend luôn thắng thông báo mặc định", async () => {
    const error = await failedRequest(401, {
      error: "Unauthorized",
      message: "Sai email hoặc mật khẩu",
    })

    expect(error.message).toBe("Sai email hoặc mật khẩu")
  })

  it("status lạ không có trong bản đồ thì vẫn rơi về statusText, không rỗng", async () => {
    const error = await failedRequest(418)

    expect(error.status).toBe(418)
    expect(error.message).toBeTruthy()
  })
})

/**
 * 500 là lỗi chưa ai bắt: Spring (include-message: always) đưa nguyên câu của exception vào body,
 * có khi kèm câu SQL, tên bảng, cả email. Câu tiếng Việt có chủ đích ở 5xx đi bằng mã khác.
 */
describe("api client — lỗi máy chủ", () => {
  it("500 không lộ câu của exception", async () => {
    const error = await failedRequest(500, {
      error: "Internal Server Error",
      message: 'could not execute statement [duplicate key value violates unique constraint "users_email_key"]',
    })

    expect(error.message).toBe("Máy chủ gặp lỗi. Thử lại sau ít phút.")
    expect(error.detail).toBeUndefined()
  })

  it("503 mang câu tiếng Việt có chủ đích thì giữ", async () => {
    const error = await failedRequest(503, { message: "Trợ lý đang gián đoạn, bạn thử lại sau ít phút." })

    expect(error.message).toBe("Trợ lý đang gián đoạn, bạn thử lại sau ít phút.")
  })

  it("502 không có body (trang HTML của nginx) nói tiếng Việt, không phải statusText", async () => {
    const error = await failedRequest(502)

    expect(error.message).toBe("Máy chủ gặp lỗi. Thử lại sau ít phút.")
  })
})

/** localStorage ghi được, để thấy client đổi token. */
function storeSession(access: string, refresh: string) {
  const store: Record<string, string> = { "fitness.accessToken": access, "fitness.refreshToken": refresh }
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value
    },
    removeItem: (key: string) => {
      delete store[key]
    },
  })
  return store
}

/** Mỗi lần gọi fetch lấy response kế tiếp trong danh sách. */
function respondInOrder(...responses: { status: number; body?: unknown }[]) {
  let i = 0
  const fetchMock = vi.fn(async (_input: string, _init?: RequestInit) => {
    const { status, body } = responses[i++]
    return { ok: status >= 200 && status < 300, status, statusText: "", json: async () => body ?? {} }
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

/**
 * Hai tab cùng hết hạn access token cùng gửi một refresh token. Tab thắng được cặp mới, tab thua
 * nhận 401 (token đã xoay) và xoá luôn cặp mới của tab thắng: người dùng bị đăng xuất ngẫu nhiên.
 */
describe("api client — refresh khi mở nhiều tab", () => {
  it("tab khác đã xoay token lúc chờ khoá: không gửi refresh token cũ, gọi lại bằng access token mới", async () => {
    const store = storeSession("A1", "R1")
    const fetchMock = respondInOrder({ status: 401 }, { status: 200 })
    vi.stubGlobal("navigator", {
      locks: {
        request: async (_name: string, fn: () => Promise<boolean>) => {
          // Tab kia giữ khoá và xoay xong trước khi tới lượt tab này.
          store["fitness.accessToken"] = "A2"
          store["fitness.refreshToken"] = "R2"
          return fn()
        },
      },
    })

    await api.get("/schedule")

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/v1/schedule", "/api/v1/schedule"])
    expect(authHeaderOf(fetchMock, 1)).toBe("Bearer A2")
    expect(store["fitness.refreshToken"]).toBe("R2")
  })

  it("trình duyệt không có Web Locks (http thường) vẫn refresh như trước", async () => {
    const store = storeSession("A1", "R1")
    const fetchMock = respondInOrder(
      { status: 401 },
      { status: 200, body: { accessToken: "A2", refreshToken: "R2" } },
      { status: 200 },
    )
    vi.stubGlobal("navigator", {})

    await api.get("/schedule")

    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/auth/refresh")
    expect(fetchMock.mock.calls[1][1]?.body).toBe(JSON.stringify({ refreshToken: "R1" }))
    expect(authHeaderOf(fetchMock, 2)).toBe("Bearer A2")
    expect(store["fitness.refreshToken"]).toBe("R2")
  })

  it("tab khác xoay token mà tab này thấy chậm: refresh 401 nhưng máy đã có cặp mới thì dùng, không đăng xuất", async () => {
    const store = storeSession("A1", "R1")
    const fetchMock = vi.fn(async (input: string) => {
      if (input === "/api/v1/auth/refresh") {
        // Thay đổi của tab kia tới nơi khi tab này đã gửi R1 (đã bị thu hồi).
        store["fitness.accessToken"] = "A2"
        store["fitness.refreshToken"] = "R2"
        return { ok: false, status: 401, statusText: "", json: async () => ({}) }
      }
      const ok = fetchMock.mock.calls.length > 1
      return { ok, status: ok ? 200 : 401, statusText: "", json: async () => ({}) }
    })
    vi.stubGlobal("fetch", fetchMock)
    vi.stubGlobal("navigator", {})

    await api.get("/schedule")

    expect(authHeaderOf(fetchMock, 2)).toBe("Bearer A2")
    expect(store["fitness.refreshToken"]).toBe("R2")
  })

  it("đăng xuất lúc đang refresh: không ghi cặp token vừa nhận vào máy", async () => {
    const store = storeSession("A1", "R1")
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      if (input === "/api/v1/auth/refresh") {
        delete store["fitness.accessToken"]
        delete store["fitness.refreshToken"]
        return { ok: true, status: 200, statusText: "", json: async () => ({ accessToken: "A2", refreshToken: "R2" }) }
      }
      return { ok: false, status: 401, statusText: "", json: async () => ({}) }
    }))
    vi.stubGlobal("navigator", {})

    await expect(api.get("/schedule")).rejects.toBeInstanceOf(ApiError)

    expect(store["fitness.refreshToken"]).toBeUndefined()
    expect(store["fitness.accessToken"]).toBeUndefined()
  })
})

/** Trợ lý trả lời mất vài giây, đủ để bấm Đăng xuất. */
describe("api client — đổi phiên trong lúc chờ trả lời", () => {
  it("đã đăng xuất: bỏ câu trả lời của người trước", async () => {
    const store = storeSession("A1", "R1")
    store["fitness.userId"] = "nguoi-a"
    store["fitness.role"] = "USER"
    respondInOrder({ status: 200, body: { answer: "của A" } })
    const waiting = api.post("/assistant/messages", {})
    delete store["fitness.userId"]

    await expect(waiting).rejects.toMatchObject({ status: 401 })
  })

  it("đã sang người khác: không gửi lại yêu cầu của người trước bằng token của người sau", async () => {
    const store = storeSession("A1", "R1")
    store["fitness.userId"] = "nguoi-a"
    store["fitness.role"] = "USER"
    const fetchMock = respondInOrder({ status: 401 })
    const waiting = api.post("/meals", {})
    Object.assign(store, { "fitness.accessToken": "B1", "fitness.refreshToken": "RB", "fitness.userId": "nguoi-b" })

    await expect(waiting).rejects.toMatchObject({ status: 401 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(store["fitness.accessToken"]).toBe("B1")
  })

  // Làm mới token cũng mất một lượt mạng, đủ để đăng xuất rồi người khác đăng nhập trên cùng máy.
  it.each([
    ["sau 401", 0, ["/api/v1/meals", "/api/v1/auth/refresh"]],
    ["token quá hạn nên làm mới trước", 20, ["/api/v1/auth/refresh"]],
  ])("sang người khác đúng lúc đang làm mới token, %s: bỏ yêu cầu, giữ phiên người mới", async (_name, minutes, urls) => {
    const store = storeSession("A1", "R1")
    Object.assign(store, {
      "fitness.userId": "nguoi-a",
      "fitness.role": "USER",
      "fitness.accessSavedAt": String(Date.now() - minutes * 60_000),
    })
    const fetchMock = vi.fn(async (input: string) => {
      if (input === "/api/v1/auth/refresh")
        Object.assign(store, { "fitness.accessToken": "B1", "fitness.refreshToken": "RB", "fitness.userId": "nguoi-b" })
      return { ok: false, status: 401, statusText: "", json: async () => ({}) }
    })
    vi.stubGlobal("fetch", fetchMock)
    vi.stubGlobal("navigator", {})

    await expect(api.post("/meals", {})).rejects.toMatchObject({ status: 401 })
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(urls)
    expect(store["fitness.accessToken"]).toBe("B1")
  })
})

/**
 * Token sống 15 phút: mở app lần nào cũng gặp token cũ. Gọi rồi mới nhận 401 là ba lượt mạng nối đuôi nhau, mà với video
 * thì là gửi trọn video hai lần.
 */
describe("api client — biết token đã hết hạn thì làm mới trước", () => {
  const minutesAgo = (m: number) => String(Date.now() - m * 60_000)

  it("quá hạn: làm mới một lần cho mọi lời gọi, rồi gọi bằng token mới", async () => {
    const store = storeSession("A1", "R1")
    store["fitness.accessSavedAt"] = minutesAgo(20)
    const fetchMock = respondInOrder(
      { status: 200, body: { accessToken: "A2", refreshToken: "R2" } },
      { status: 200 },
      { status: 200 },
    )
    vi.stubGlobal("navigator", {})

    await Promise.all([api.get("/me/profile"), api.get("/schedule")])

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/auth/refresh",
      "/api/v1/me/profile",
      "/api/v1/schedule",
    ])
    expect(authHeaderOf(fetchMock, 1)).toBe("Bearer A2")
    expect(Number(store["fitness.accessSavedAt"])).toBeGreaterThan(Date.now() - 5_000)
  })

  it("còn hạn, hay phiên cũ chưa có mốc giờ: gọi thẳng", async () => {
    const store = storeSession("A1", "R1")
    const fetchMock = respondInOrder({ status: 200 }, { status: 200 })

    await api.get("/schedule")
    store["fitness.accessSavedAt"] = minutesAgo(5)
    await api.get("/schedule")

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/v1/schedule", "/api/v1/schedule"])
  })
})

/** XHR giả: test tự bắn các sự kiện mà trình duyệt bắn khi gửi video. */
class FakeXhr {
  static last: FakeXhr
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
    onprogress: null,
  }
  status = 0
  statusText = ""
  response: unknown = null
  responseType = ""
  timeout = 0
  headers: Record<string, string> = {}
  onload: (() => void) | null = null
  ontimeout: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null

  constructor() {
    FakeXhr.last = this
  }
  open() {}
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send() {}
  abort() {
    this.onabort?.()
  }
  respond(status: number, body: unknown) {
    this.status = status
    this.response = body
    this.onload?.()
  }
}

/**
 * Gửi video qua 4G: Cloudflare cắt request tải lên quá ~125 s, Safari iPhone bị cắt thì không báo gì nên
 * nút "Đang gửi…" đứng mãi (doc/bay-trien-khai-v1.md 2.14). Phải có tiến độ, Huỷ, và câu lỗi rõ.
 */
describe("api.uploadForm — gửi video có tiến độ", () => {
  beforeEach(() => vi.stubGlobal("XMLHttpRequest", FakeXhr))

  function send(onProgress = vi.fn(), controller = new AbortController()) {
    return api.uploadForm<{ id: string }>("/reviews", new FormData(), { onProgress, signal: controller.signal })
  }

  it("báo tiến độ, gắn token, trả JSON khi xong", async () => {
    storeTokens("A1")
    const onProgress = vi.fn()
    const done = send(onProgress)

    FakeXhr.last.upload.onprogress!({ lengthComputable: true, loaded: 25, total: 100 })
    FakeXhr.last.respond(202, { id: "r1" })

    await expect(done).resolves.toEqual({ id: "r1" })
    expect(onProgress).toHaveBeenCalledWith(0.25)
    expect(FakeXhr.last.headers.Authorization).toBe("Bearer A1")
  })

  it("gửi quá lâu thì tự dừng, báo mạng chậm thay vì đứng mãi", async () => {
    const done = send()

    expect(FakeXhr.last.timeout).toBeGreaterThan(0)
    FakeXhr.last.ontimeout!()

    await expect(done).rejects.toThrow(/Mạng chậm/)
  })

  it("Cloudflare trả 524 cũng là mạng chậm, không phải máy chủ hỏng", async () => {
    const done = send()
    FakeXhr.last.respond(524, null)

    await expect(done).rejects.toThrow(/Mạng chậm/)
  })

  it("phiên hết hạn giữa lúc gửi thì tiến độ về 0, nút Huỷ không bị khoá ở 100%", async () => {
    // Cloudflare nhận trọn video rồi mới trả 401: thanh đã lên 100% nhưng máy chủ chưa nhận gì.
    const onProgress = vi.fn()
    const done = send(onProgress)

    FakeXhr.last.upload.onprogress!({ lengthComputable: true, loaded: 100, total: 100 })
    FakeXhr.last.respond(401, null)

    await expect(done).rejects.toBeInstanceOf(ApiError)
    expect(onProgress.mock.calls.map((call) => call[0])).toEqual([1, 0])
  })

  it("đã huỷ từ trước thì không gửi gì", async () => {
    const controller = new AbortController()
    controller.abort()
    const before = FakeXhr.last

    await expect(send(vi.fn(), controller)).rejects.toMatchObject({ name: "AbortError" })
    expect(FakeXhr.last).toBe(before)
  })

  it("bấm Huỷ thì dừng gửi", async () => {
    const controller = new AbortController()
    const done = send(vi.fn(), controller)

    controller.abort()

    await expect(done).rejects.toMatchObject({ name: "AbortError" })
  })
})
