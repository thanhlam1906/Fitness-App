import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, create, type ReactTestRenderer } from "react-test-renderer"
import { Text } from "react-native"
import { api } from "~/api/client"
import { EatenChart } from "./EatenChart"

// lucide-react-native chỉ có bản ESM, jest không nạp được.
jest.mock("lucide-react-native", () => new Proxy({}, { get: () => () => null }))
jest.mock("~/api/client", () => ({ api: { get: jest.fn() } }))
jest.mock("~/components/ui/Skeleton", () => ({ Skeleton: () => null }))
const get = api.get as jest.Mock

const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
let view: ReactTestRenderer

afterEach(() => {
  act(() => view.unmount())
  client.clear()
  get.mockReset()
})

// React Query báo kết quả qua setTimeout: đợi tới lúc hết trạng thái chờ.
async function render() {
  act(() => {
    view = create(
      <QueryClientProvider client={client}>
        <EatenChart />
      </QueryClientProvider>,
    )
  })
  for (let i = 0; i < 20 && view.root.findAll((n) => n.props.accessibilityLabel === "Đang tải").length > 0; i++) {
    await act(() => new Promise((r) => setTimeout(r, 5)))
  }
}

const texts = () => view.root.findAllByType(Text).map((t) => [t.props.children].flat().join(""))
const pressable = (label: string) => view.root.findAll((n) => n.props.accessibilityLabel === label && n.props.onPress)[0]

test("chạm một ngày thì hiện ngày và calo, ngày chưa tích không chạm được", async () => {
  get.mockResolvedValue({
    targetKcal: 3010,
    days: [
      { date: "2026-12-30", eatenKcal: 2400 },
      { date: "2026-12-31", eatenKcal: null },
      { date: "2027-01-01", eatenKcal: 2910 },
    ],
  })
  await render()

  expect(get).toHaveBeenCalledWith("/meals/history?days=7")
  act(() => pressable("1/1: 2.910 calo").props.onPress())

  expect(texts()).toContain("1/1: 2.910 calo")
  expect(pressable("31/12: 0 calo")).toBeUndefined()
})

test("chưa tích ngày nào thì một dòng nhắc", async () => {
  get.mockResolvedValue({ targetKcal: null, days: [{ date: "2027-01-01", eatenKcal: null }] })
  await render()

  expect(texts()).toContain("Tích món đã ăn để xem biểu đồ")
})
