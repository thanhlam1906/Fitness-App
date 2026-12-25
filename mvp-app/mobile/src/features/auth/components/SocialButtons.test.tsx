import { act, create, type ReactTestRenderer } from "react-test-renderer"
import { api } from "~/api/client"
import { getSocialToken } from "~/features/auth/utils/socialSdk"
import { SocialButtons } from "./AuthLayout"

const mockSocialLogin = jest.fn()
jest.mock("~/api/client", () => ({ api: { get: jest.fn(), post: jest.fn() } }))
jest.mock("~/features/auth/utils/socialSdk", () => ({ getSocialToken: jest.fn() }))
jest.mock("~/features/auth/components/AuthContext", () => ({ useAuth: () => ({ socialLogin: mockSocialLogin }) }))
// Gói này chỉ có bản ESM, jest không nạp được; màn này không vẽ biểu tượng nào của nó.
jest.mock("lucide-react-native", () => ({ Eye: "Eye", EyeOff: "EyeOff" }))

let screen: ReactTestRenderer
const text = () => JSON.stringify(screen.toJSON())
const button = (name: string) => screen.root.findByProps({ accessibilityLabel: `Đăng nhập bằng ${name}` }).props

beforeEach(async () => {
  jest.clearAllMocks()
  await act(async () => {
    screen = create(<SocialButtons />)
  })
})
afterEach(() => act(async () => screen.unmount()))

test.each([
  ["Google", "google"],
  ["Facebook", "facebook"],
] as const)("vừa mở màn: %s sáng sẵn, không chữ Sắp có, bấm là mở ngay không hỏi server", async (name, provider) => {
  expect(text()).not.toMatch(/sắp có/i)
  expect(button(name).disabled).toBe(false)

  jest.mocked(getSocialToken).mockResolvedValue("ma-dang-nhap")
  await act(async () => button(name).onPress())

  expect(getSocialToken).toHaveBeenCalledWith(provider)
  expect(mockSocialLogin).toHaveBeenCalledWith(provider, "ma-dang-nhap")
  expect(api.get).not.toHaveBeenCalled()
})

test("đăng nhập hỏng: hiện lý do, hai nút vẫn bấm lại được", async () => {
  jest.mocked(getSocialToken).mockRejectedValue(new Error("Máy này thiếu Google Play Services"))
  await act(async () => button("Google").onPress())

  expect(text()).toContain("Máy này thiếu Google Play Services")
  expect(button("Google").disabled).toBe(false)
  expect(button("Facebook").disabled).toBe(false)
})
