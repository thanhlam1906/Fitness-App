import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, create, type ReactTestRenderer } from "react-test-renderer"
import { Text } from "react-native"
import type { ScheduleResponse } from "@/features/schedule/types"
import { ScheduleBuilder } from "./ScheduleBuilder"

// lucide-react-native chỉ có bản ESM, jest không nạp được.
jest.mock("lucide-react-native", () => new Proxy({}, { get: () => () => null }))
// reanimated cần bản native, jest không nạp được. Bài kiểm này không mở khung trượt nào.
jest.mock("react-native-reanimated", () => ({ useReducedMotion: () => true }))
jest.mock("~/components/ui/Sheet", () => ({ Sheet: () => null, SheetHeader: () => null }))
jest.mock("~/components/ui/Picker", () => ({ PickerField: () => null }))
jest.mock("~/api/client", () => ({ api: { get: jest.fn(() => new Promise(() => {})), post: jest.fn() } }))

const schedule = (status: string) =>
  ({ programId: "p", startDate: "2026-12-01", restDays: [], workouts: [{ id: "w", scheduledOn: "2026-12-26", weekIndex: 1, label: "A", status, inProgress: false, exercises: [] }] }) as unknown as ScheduleResponse

let screen: ReactTestRenderer
let client: QueryClient
const open = (cached?: ScheduleResponse) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (cached) client.setQueryData(["schedule"], cached)
  act(() => {
    screen = create(
      <QueryClientProvider client={client}>
        <ScheduleBuilder onCreated={() => {}} />
      </QueryClientProvider>,
    )
  })
}
const text = () => screen.root.findAllByType(Text).map((t) => [t.props.children].flat().join("")).join(" | ")
afterEach(() => {
  act(() => screen.unmount())
  client.clear()
})

test("đang tập dở một chương trình: báo trước hai điều sẽ mất", () => {
  open(schedule("PLANNED"))
  expect(text()).toContain("Chương trình đang tập sẽ dừng. Lịch này không tự tăng tạ.")
})

test("chương trình cũ đã hết buổi: không còn gì để dừng, chỉ báo lịch này không tự tăng tạ", () => {
  open(schedule("DONE"))
  expect(text()).toContain("Lịch này không tự tăng tạ.")
  expect(text()).not.toContain("sẽ dừng")
})

test("người mới tạo xong lịch, lịch mới về: cảnh báo không nháy lên", async () => {
  open()
  await act(async () => {
    client.setQueryData(["schedule"], schedule("PLANNED"))
    // TanStack Query báo cho màn ở nhịp sau, không phải ngay trong lệnh trên.
    await new Promise((done) => setTimeout(done, 0))
  })
  expect(text()).not.toMatch(/sẽ dừng|tự tăng tạ/)
})
