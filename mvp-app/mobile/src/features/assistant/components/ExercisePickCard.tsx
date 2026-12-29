import { Pressable, Text, View } from "react-native"
import { ChevronRight } from "lucide-react-native"
import type { ExercisePick } from "@/features/assistant/types"
import { cn } from "@/lib/cn"
import { IconText } from "~/components/StatusViews"
import { usePick } from "~/features/assistant/api/useThreads"
import { useColors } from "~/lib/theme"

/** Thẻ chọn bài muốn chấm, bản mobile của ExercisePickCard web: bấm là mở thẻ chấm form, không qua LLM. */
export function ExercisePickCard({ threadId, picks }: { threadId: string; picks: ExercisePick[] }) {
  const colors = useColors()
  const pick = usePick(threadId)
  return (
    <View className="mt-2.5 gap-2">
      {picks.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          accessibilityState={{ disabled: pick.isPending }}
          disabled={pick.isPending}
          onPress={() => pick.mutate(p.id)}
          className={cn(
            "flex-row items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 active:bg-surface-2",
            pick.isPending && "opacity-60",
          )}
        >
          <Text className="flex-1 text-sm font-bold text-text">{p.nameEn}</Text>
          <ChevronRight size={16} color={colors["text-muted"]} />
        </Pressable>
      ))}
      {pick.isError && <IconText>{pick.error.message}</IconText>}
    </View>
  )
}
