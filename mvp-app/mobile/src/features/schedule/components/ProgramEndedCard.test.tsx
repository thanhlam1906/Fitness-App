import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, create, type ReactTestRenderer } from "react-test-renderer"
import { Text } from "react-native"
import type { ScheduledWorkoutView } from "@/features/schedule/types"
import { api } from "~/api/client"
import { ProgramEndedCard } from "./ProgramEndedCard"

const mockPush = jest.fn()
// lucide-react-native chỉ có bản ESM, jest không nạp được.
jest.mock("lucide-react-native", () => new Proxy({}, { get: () => () => null }))
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock("~/api/client", () => ({ api: { post: jest.fn() } }))

const workout = (status: string) => ({ id: status, status }) as unknown as ScheduledWorkoutView
const client = new QueryClient()
let card: ReactTestRenderer

beforeEach(() => {
  act(() => {
    card = create(
      <QueryClientProvider client={client}>
        <ProgramEndedCard workouts={[workout("DONE"), workout("MISSED")]} />
      </QueryClientProvider>,
    )
  })
})
afterEach(() => {
  act(() => card.unmount())
  client.clear()
})

const texts = () => card.root.findAllByType(Text).map((t) => [t.props.children].flat().join(""))
const press = (label: string) =>
  act(async () => {
    card.root.findAllByProps({ accessibilityRole: "button" }).find((b) => b.findAllByType(Text)[0].props.children === label)!.props.onPress()
  })

test("đếm số buổi đã tập, ba nút đưa tới đúng chỗ", async () => {
  expect(texts()).toContain("đã tập 1/2 buổi")

  await press("Chọn lịch khác")
  await press("Tự thiết kế")
  expect(mockPush.mock.calls).toEqual([["/program"], ["/my-schedule"]])

  jest.mocked(api.post).mockResolvedValue(undefined)
  await press("Tập tiếp 4 tuần")
  expect(api.post).toHaveBeenCalledWith("/schedule/continue", {})
})

test("không xếp được thì báo lý do ngay trong thẻ", async () => {
  jest.mocked(api.post).mockRejectedValue(new Error("Mất mạng"))
  await press("Tập tiếp 4 tuần")
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0))
  })
  expect(texts().join(" | ")).toContain("Mất mạng")
})
