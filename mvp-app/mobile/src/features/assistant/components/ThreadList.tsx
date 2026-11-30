import { useState } from "react"
import { Pressable, ScrollView, Text, View } from "react-native"
import { SquarePen, Trash2 } from "lucide-react-native"
import { formatDayMonth } from "@/lib/format"
import { cn } from "@/lib/cn"
import { IconText } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { Skeleton } from "~/components/ui/Skeleton"
import { useDeleteThread, useThreads } from "~/features/assistant/api/useThreads"
import { colors } from "~/theme"

/**
 * Danh sách cuộc trò chuyện lưu trên máy chủ, bản mobile của ThreadList web, nằm trong khung trượt. Xoá là xoá hẳn
 * nên hỏi lại ngay tại dòng đó; góp ý "cái này sai" đã gửi vẫn giữ.
 */
export function ThreadList({
  currentId,
  onOpen,
  onNew,
}: {
  currentId: string | null
  onOpen: (id: string) => void
  onNew: () => void
}) {
  const threads = useThreads()
  const remove = useDeleteThread()
  const [confirming, setConfirming] = useState<string | null>(null)
  const list = threads.data?.pages.flat()

  return (
    <ScrollView className="px-4" contentContainerClassName="gap-1 pb-6 pt-1">
      <Text className="mb-2.5 text-[15px] font-bold text-text">Các cuộc trò chuyện</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onNew}
        className="mb-2.5 flex-row items-center gap-2 rounded-md bg-accent px-3 py-2.5"
      >
        <SquarePen size={16} color={colors["accent-fg"]} />
        <Text className="text-sm font-extrabold text-accent-fg">Cuộc trò chuyện mới</Text>
      </Pressable>
      {threads.isLoading && (
        <View accessible accessibilityLabel="Đang tải" className="gap-1">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </View>
      )}
      {threads.isError && <IconText>{threads.error.message}</IconText>}
      {list?.length === 0 && <Text className="text-[13px] text-text-muted">Chưa có cuộc trò chuyện nào.</Text>}
      {list?.map((t) =>
        confirming === t.id ? (
          <View key={t.id} className="rounded-md border border-border p-3.5">
            <Text className="font-bold text-text">Xoá cuộc trò chuyện này?</Text>
            <Text className="mt-1 text-[13px] leading-5 text-text-muted">
              Câu hỏi và câu trả lời bị xoá hẳn, không khôi phục được. Góp ý bạn đã gửi được giữ để cải thiện trợ lý.
            </Text>
            {remove.isError && <IconText className="mt-2">{remove.error.message}</IconText>}
            <View className="mt-3 flex-row gap-2">
              <Button variant="secondary" size="sm" className="flex-1" onPress={() => setConfirming(null)}>
                Huỷ
              </Button>
              <Pressable
                accessibilityRole="button"
                disabled={remove.isPending}
                onPress={() => remove.mutate(t.id, { onSuccess: () => setConfirming(null) })}
                className={cn("h-[38px] flex-1 items-center justify-center rounded-sm bg-danger", remove.isPending && "opacity-50")}
              >
                <Text className="text-sm font-bold text-white">Xoá</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View key={t.id} className={cn("flex-row items-center rounded-md", t.id === currentId && "bg-surface-2")}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: t.id === currentId }}
              onPress={() => onOpen(t.id)}
              className="flex-1 flex-row items-center gap-2 py-2.5 pl-2"
            >
              <Text className="flex-1 text-sm text-text" numberOfLines={1}>
                {t.title}
              </Text>
              <Text className="text-xs text-text-muted" style={{ fontVariant: ["tabular-nums"] }}>
                {formatDayMonth(t.updatedAt)}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Xoá ${t.title}`}
              onPress={() => {
                remove.reset()
                setConfirming(t.id)
              }}
              className="size-11 items-center justify-center"
            >
              <Trash2 size={16} color={colors["text-muted"]} />
            </Pressable>
          </View>
        ),
      )}
      {threads.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1"
          disabled={threads.isFetchingNextPage}
          onPress={() => void threads.fetchNextPage()}
        >
          Xem cuộc cũ hơn
        </Button>
      )}
    </ScrollView>
  )
}
