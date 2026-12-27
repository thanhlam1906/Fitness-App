import { act, create, type ReactTestRenderer } from "react-test-renderer"
import * as SplashScreen from "expo-splash-screen"
import { prefetchFirstScreen } from "~/components/tabData"
import { getStoredSession } from "~/features/auth/utils/tokenStorage"
import { setCurrentThread } from "~/features/assistant/utils/currentThread"
import RootLayout from "../app/_layout"

// Màn chờ lúc mở app (app/_layout.tsx): tắt khi Lịch có dữ liệu, khi hết phiên, hoặc chậm quá 4 giây.
const mockLoggedOut = new Set<() => void>()
jest.mock("../global.css", () => ({}))
jest.mock("expo-splash-screen", () => ({ preventAutoHideAsync: jest.fn(() => Promise.resolve(true)), hide: jest.fn() }))
jest.mock("expo-router", () => ({ Stack: () => null }))
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }))
jest.mock("~/api/client", () => ({
  onLoggedOut: (handler: () => void) => {
    mockLoggedOut.add(handler)
    return () => mockLoggedOut.delete(handler)
  },
}))
jest.mock("~/features/auth/components/AuthContext", () => ({ AuthProvider: ({ children }: { children: unknown }) => children }))
jest.mock("~/features/auth/utils/tokenStorage", () => ({ hydrate: jest.fn(() => Promise.resolve()), getStoredSession: jest.fn() }))
jest.mock("~/features/assistant/utils/currentThread", () => ({
  hydrateCurrentThread: jest.fn(() => Promise.resolve()),
  setCurrentThread: jest.fn(),
}))
jest.mock("~/components/tabData", () => ({ prefetchFirstScreen: jest.fn() }))

const user = { userId: "u1", role: "USER" }
let screen: ReactTestRenderer

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  mockLoggedOut.clear()
  jest.mocked(getStoredSession).mockReturnValue(user as never)
  // Lịch không bao giờ về, trừ bài nào tự đặt khác.
  jest.mocked(prefetchFirstScreen).mockReturnValue(new Promise(() => {}))
})
afterEach(async () => {
  await act(async () => screen.unmount())
  jest.useRealTimers()
})

async function open() {
  await act(async () => {
    screen = create(<RootLayout />)
  })
}

test("lịch về thì tắt màn chờ ngay, không chờ đủ 4 giây", async () => {
  jest.mocked(prefetchFirstScreen).mockResolvedValue([] as never)
  await open()
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1)
  expect(mockLoggedOut.size).toBe(0)
})

test("mạng treo: giữ màn chờ tới 4 giây rồi vào app", async () => {
  await open()
  await act(async () => jest.advanceTimersByTime(3999))
  expect(SplashScreen.hide).not.toHaveBeenCalled()
  await act(async () => jest.advanceTimersByTime(1))
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1)
  expect(setCurrentThread).not.toHaveBeenCalled()
  expect(mockLoggedOut.size).toBe(0)
})

test.each([null, { userId: "a1", role: "ADMIN" }])("chưa đăng nhập hoặc quản trị: tắt ngay, không tải lịch", async (session) => {
  jest.mocked(getStoredSession).mockReturnValue(session as never)
  await open()
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1)
  expect(prefetchFirstScreen).not.toHaveBeenCalled()
})

test("hết phiên lúc còn màn chờ: tắt ngay và xoá cuộc trò chuyện của người cũ", async () => {
  await open()
  jest.mocked(getStoredSession).mockReturnValue(null)
  await act(async () => mockLoggedOut.forEach((handler) => handler()))
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1)
  expect(setCurrentThread).toHaveBeenCalledWith(null)
  expect(mockLoggedOut.size).toBe(0)
})
