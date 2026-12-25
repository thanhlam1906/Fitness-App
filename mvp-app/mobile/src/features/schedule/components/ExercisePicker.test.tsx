import { FlatList, Text } from "react-native"
import { act, create, type ReactTestRenderer } from "react-test-renderer"
import type { ExerciseRow } from "@/features/exercise/types"
import { ExercisePicker } from "./ExercisePicker"

// lucide-react-native chỉ có bản ESM, jest không nạp được.
jest.mock("lucide-react-native", () => ({ ChevronRight: () => null, Search: () => null }))
jest.mock("~/components/ExerciseImage", () => ({ ExerciseImage: () => null }))

const exercises = Array.from({ length: 60 }, (_, i) => ({
  id: `e${i}`,
  slug: `bai-${i}`,
  nameEn: `Exercise ${i}`,
  nameVi: null,
  muscleGroups: ["CHEST"],
  updatedAt: "2026-12-25T00:00:00Z",
})) as unknown as ExerciseRow[]

describe("ExercisePicker", () => {
  let picker: ReactTestRenderer
  beforeEach(() => {
    act(() => {
      picker = create(<ExercisePicker exercises={exercises} onPick={() => {}} />)
    })
  })
  afterEach(() => act(() => picker.unmount()))

  it("bài thứ 51 trở đi vẫn có trong danh sách", () => {
    expect(picker.root.findByType(FlatList).props.data).toHaveLength(60)
  })

  it("đang cuộn giữa danh sách mà gõ tìm thì về đầu, không để kết quả đầu khuất phía trên", () => {
    const scroll = jest.spyOn(FlatList.prototype, "scrollToOffset").mockClear()
    act(() => picker.root.findByProps({ placeholder: "Tìm bài" }).props.onChangeText("Exercise 1"))
    expect(scroll).toHaveBeenCalledWith({ offset: 0, animated: false })
  })

  it("không có câu báo đang hiện bao nhiêu bài", () => {
    const texts = picker.root.findAllByType(Text).map((t) => [t.props.children].flat().join(""))
    expect(texts.join(" | ")).not.toMatch(/Hiện 50|thu hẹp/)
  })
})
