import { ScrollView, Text, View } from "react-native"
import { ExerciseGuideBody } from "~/components/ExerciseGuideBody"
import { Sheet, SheetHeader } from "~/components/ui/Sheet"
import { Skeleton } from "~/components/ui/Skeleton"
import { useExercise } from "~/features/exercise/api/useExercises"

/**
 * Hướng dẫn một bài ở màn chi tiết chương trình, bản mobile của ExerciseGuideByIdSheet web: danh sách gợi ý không
 * kèm phần hướng dẫn (cách tập, lỗi hay gặp) nên mở bài nào thì tải bài đó.
 */
export function ExerciseGuideByIdSheet({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const exercise = useExercise(id)
  const ex = exercise.data
  return (
    <Sheet open onClose={onClose} label={name}>
      <SheetHeader title={name} onCancel={onClose} />
      <ScrollView className="px-4" contentContainerClassName="pb-7">
        {ex ? (
          <ExerciseGuideBody
            slug={ex.slug}
            imageVersion={ex.updatedAt}
            description={ex.description}
            muscleGroups={ex.muscleGroups}
            stepsVi={ex.stepsVi}
            mistakesVi={ex.mistakesVi}
          />
        ) : exercise.isError ? (
          <Text className="py-6 text-center text-[13px] text-text-muted">Không mở được hướng dẫn bài này.</Text>
        ) : (
          <View accessible accessibilityLabel="Đang tải" className="gap-3">
            <Skeleton className="aspect-[4/3] w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </View>
        )}
      </ScrollView>
    </Sheet>
  )
}
