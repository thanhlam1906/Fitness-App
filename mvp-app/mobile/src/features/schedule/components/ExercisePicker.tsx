import { useEffect, useRef, useState } from "react"
import { FlatList, Pressable, Text, View, type TextInput } from "react-native"
import { ChevronRight } from "lucide-react-native"
import type { ExerciseRow } from "@/features/exercise/types"
import { filterExercises } from "@/lib/exerciseFilter"
import { ExerciseImage } from "~/components/ExerciseImage"
import { ExerciseSearch, NoMatch } from "~/components/ExerciseSearch"
import { useColors } from "~/lib/theme"

/**
 * Chọn một bài trong khung trượt (sửa buổi, tự thiết kế lịch) — bản mobile của ExercisePicker web: ô tìm
 * không dấu và chip nhóm cơ thay cho danh sách xổ ra cả ~40 bài (doc/design-gon-giao-dien-user-v1.md §6).
 * Ô tìm đứng yên ở đầu, chỉ danh sách cuộn (web dùng sticky trong vùng cuộn của khung). Khác web: danh sách tự vẽ thêm
 * khi cuộn nên xem được cả 1.328 bài, không dừng ở bài thứ 50 rồi phải ghi câu giải thích (người dùng chốt 12-25).
 */
export function ExercisePicker({
  exercises,
  onPick,
  autoFocus = false,
}: {
  /** Đã theo thứ tự tên: useExercises sắp sẵn. */
  exercises: ExerciseRow[]
  onPick: (exercise: ExerciseRow) => void
  /** Mở thành trang con trong khung: đưa focus vào ô tìm. */
  autoFocus?: boolean
}) {
  const colors = useColors()
  const [query, setQuery] = useState("")
  const [muscle, setMuscle] = useState<string | null>(null)
  const searchRef = useRef<TextInput>(null)
  const listRef = useRef<FlatList>(null)
  // FlatList giữ nguyên chỗ đang cuộn khi danh sách đổi: đang ở bài thứ 300 mà gõ tìm thì các kết quả đầu khuất phía trên.
  useEffect(() => listRef.current?.scrollToOffset({ offset: 0, animated: false }), [query, muscle])

  return (
    <View className="flex-shrink">
      <View className="px-4 pb-2">
        <ExerciseSearch
          inputRef={searchRef}
          autoFocus={autoFocus}
          exercises={exercises}
          query={query}
          muscle={muscle}
          onQuery={setQuery}
          onMuscle={setMuscle}
        />
      </View>
      <FlatList
        ref={listRef}
        className="flex-shrink"
        contentContainerClassName="px-4 pb-6 pt-1"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={filterExercises(exercises, query, muscle)}
        keyExtractor={(exercise) => exercise.id}
        initialNumToRender={12}
        // Giữ khoảng 3 màn trên dưới: mỗi dòng có một ảnh, giữ mặc định 10 màn là tải cả trăm ảnh một lúc.
        windowSize={7}
        ListEmptyComponent={
          <NoMatch
            onClear={() => {
              setQuery("")
              setMuscle(null)
              searchRef.current?.focus()
            }}
          />
        }
        renderItem={({ item: exercise }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => onPick(exercise)}
            className="mb-1.5 flex-row items-center gap-2.5 rounded-md bg-bg p-2.5 active:bg-surface-2"
          >
            <ExerciseImage slug={exercise.slug} version={exercise.updatedAt} alt="" variant="thumb" />
            <View className="flex-1">
              <Text className="text-[15px] font-semibold text-text" numberOfLines={1}>
                {exercise.nameEn}
              </Text>
              {exercise.nameVi && exercise.nameVi.toLowerCase() !== exercise.nameEn.toLowerCase() && (
                <Text className="text-[13px] text-text-muted" numberOfLines={1}>
                  {exercise.nameVi}
                </Text>
              )}
            </View>
            <ChevronRight size={18} color={colors["text-muted"]} />
          </Pressable>
        )}
      />
    </View>
  )
}
