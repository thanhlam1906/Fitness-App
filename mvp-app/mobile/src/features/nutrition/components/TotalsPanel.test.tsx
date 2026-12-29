import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer"
import { Text } from "react-native"
import type { MealDay, NutritionSettings } from "@/features/nutrition/types"
import { api } from "~/api/client"
import { TargetSheet } from "./TargetSheet"
import { TotalsPanel } from "./TotalsPanel"

// lucide-react-native chỉ có bản ESM, jest không nạp được.
jest.mock("lucide-react-native", () => new Proxy({}, { get: () => () => null }))
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock("~/api/client", () => ({ api: { get: jest.fn() } }))
// reanimated cần bản native, jest không nạp được: tấm trượt thay bằng bản dựng thẳng nội dung khi mở.
jest.mock("~/components/ui/Sheet", () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
}))
jest.mock("~/components/ui/Skeleton", () => ({ Skeleton: () => null }))
const get = api.get as jest.Mock

const totals = { kcal: 1800, proteinG: 120, carbG: 200, fatG: 50 }
const target = { kcal: 2200, proteinG: 150, carbG: 240, fatG: 60, custom: true, suggested: null }
const day = { date: "2026-12-29", entries: [], planned: totals, eaten: totals, target } as unknown as MealDay
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
let view: ReactTestRenderer

function render(node: React.ReactNode) {
  act(() => {
    view = create(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
  })
}
afterEach(() => {
  act(() => view.unmount())
  client.clear()
  get.mockReset()
})

const textsIn = (node: ReactTestInstance) => node.findAllByType(Text).map((t) => [t.props.children].flat().join(""))
const editButton = () => view.root.findAll((n) => n.props.accessibilityLabel === "Sửa mức ăn" && n.props.onPress)[0]

test("chưa mở tấm sửa thì chưa gọi cài đặt mức ăn", () => {
  render(<TotalsPanel day={day} />)
  expect(get).not.toHaveBeenCalled()
})

test("trình đọc màn hình vẫn đọc được số trong khung, nút sửa mức ăn đứng riêng", async () => {
  get.mockResolvedValue({ target } as unknown as NutritionSettings)
  render(<TotalsPanel day={day} />)

  expect(textsIn(editButton())).not.toContain("1.800")
  const panel = view.root.findAll((n) => n.props.accessible === false && n.props.onPress)
  expect(panel).toHaveLength(1)

  await act(async () => editButton().props.onPress())
  expect(get).toHaveBeenCalledWith("/nutrition/settings")
})

test("tự đặt khi chưa đủ hồ sơ: không có gợi ý nên không có nút Về mức gợi ý", async () => {
  const settings = { meals: [], avoid: [], allergies: [], minKcal: 1200, target } as unknown as NutritionSettings
  get.mockResolvedValue(settings)
  // Ghi sẵn vào cache: tấm dựng form ngay, không phải đoán bao lâu thì lượt gọi xong khi máy đang chạy nhiều bài.
  client.setQueryData(["nutrition-settings"], settings)
  render(<TargetSheet open onClose={jest.fn()} />)

  const all = textsIn(view.root)
  expect(all).toContain("Lưu")
  expect(all).not.toContain("Về mức gợi ý")
})
