import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { Animated, KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useMutationState } from "@tanstack/react-query"
import { BookOpen, CalendarDays, ChevronRight, Film, Image as ImageIcon, Menu, SquarePen, TrendingUp } from "lucide-react-native"
import type { Card, Message } from "@/features/assistant/types"
import { cn } from "@/lib/cn"
import { ApiError } from "~/api/client"
import { AssistantMark } from "~/components/AssistantMark"
import { Sheet } from "~/components/ui/Sheet"
import { Skeleton } from "~/components/ui/Skeleton"
import { WrongFeedbackButton } from "~/features/feedback/components/WrongFeedbackButton"
import { getCurrentThread, setCurrentThread, subscribe } from "~/features/assistant/utils/currentThread"
import { ASK_KEY, useAssistant, type AskVariables } from "~/features/assistant/api/useAssistant"
import { useThread } from "~/features/assistant/api/useThreads"
import { Composer } from "~/features/assistant/components/Composer"
import { plainText } from "@/features/assistant/utils/plainText"
import { videoTarget } from "@/features/assistant/utils/videoTarget"
import { ExerciseCards } from "~/features/assistant/components/ExerciseCards"
import { ExercisePickCard } from "~/features/assistant/components/ExercisePickCard"
import { FormCheckResultCard } from "~/features/assistant/components/FormCheckResultCard"
import { FormCheckStartCard } from "~/features/assistant/components/FormCheckStartCard"
import { MealImpactCard } from "~/features/assistant/components/MealImpactCard"
import { MealPlanCard } from "~/features/assistant/components/MealPlanCard"
import { PendingReviewCard } from "~/features/assistant/components/PendingReviewCard"
import { ThreadList } from "~/features/assistant/components/ThreadList"
import { useLoop } from "~/lib/useLoop"
import { useColors } from "~/lib/theme"

/** Ba câu mẫu phủ ba loại trợ lý trả lời được: lịch, tiến bộ (tool), kiến thức (tài liệu). */
const SUGGESTIONS = [
  { question: "Tuần này tôi tập gì?", Icon: CalendarDays },
  { question: "4 tuần qua tôi tiến bộ thế nào?", Icon: TrendingUp },
  { question: "RPE là gì?", Icon: BookOpen },
]

/**
 * Màn trợ lý — bản mobile của AssistantPage web, theo mockup doc/mockup-tro-ly và doc/mockup-cham-form-chat.
 * Cuộc trò chuyện lưu trên máy chủ, máy chỉ nhớ cuộc đang mở; chấm form chạy ngay trong cuộc trò chuyện. Không SSE
 * (NumberGuard cần câu trả lời đầy đủ mới quyết giữ hay bỏ) nên có ba chấm "đang trả lời" thay vì chữ chạy dần.
 *
 * Không dùng Screen chung: ô nhập phải dính ngay trên bàn phím và thanh tab, danh sách tin tự cuộn.
 */
export default function AssistantScreen() {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const currentId = useSyncExternalStore(subscribe, getCurrentThread)
  const thread = useThread(currentId)
  const [listOpen, setListOpen] = useState(false)
  const pickRef = useRef<(() => void) | null>(null)
  const pickVideos = () => pickRef.current?.()
  const ask = useAssistant()
  // Đọc theo mutationKey, không theo ask.isPending: chuyển tab rồi quay lại lúc câu cũ chưa có trả lời vẫn thấy đúng
  // là đang chờ (code-reviewer 09-29 #2).
  const asking = useMutationState({
    filters: { mutationKey: ASK_KEY, status: "pending" },
    select: (m) => m.state.variables as AskVariables,
  })
  const waiting = asking.filter((v) => v.threadId === currentId)
  const pending = asking.length > 0
  const failed = ask.isError && ask.variables.threadId === currentId ? ask : null
  const notFound = thread.error instanceof ApiError && thread.error.status === 404
  const messages = thread.data?.messages ?? []
  const pendingReviews = thread.data?.pendingReviews ?? []
  const list = useRef<ScrollView>(null)
  const empty = !currentId && waiting.length === 0 && !failed
  // Lần chấm mà video gửi ở ô nhập sẽ gộp vào: chỉ thẻ kết quả đó có nút "Gửi thêm video".
  const mergeInto = videoTarget(messages, pendingReviews)?.parentRequestId

  // Cuộc đang mở đã bị xoá ở máy khác: về cuộc mới thay vì đứng ở lỗi.
  useEffect(() => {
    if (notFound) setCurrentThread(null)
  }, [notFound])

  // `pending` chỉ đổi sau lần vẽ lại kế tiếp: hai lần chạm sát nhau (giả lập chậm) cùng đọc giá trị cũ rồi cùng gửi,
  // ra hai tin giống nhau và hai câu trả lời. Cờ ref đổi ngay lập tức (ee6c756 của feat/thu-vien-bai).
  const sending = useRef(false)

  function send(question: string) {
    if (!question || pending || sending.current) return
    sending.current = true
    ask.mutate({ question, threadId: currentId }, { onSettled: () => (sending.current = false) })
  }

  function open(id: string | null) {
    setCurrentThread(id)
    setListOpen(false)
  }

  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-bg">
      <View className="flex-1 px-5 pb-3" style={{ paddingTop: insets.top + 16 }}>
        <View className="flex-row items-center gap-2.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Các cuộc trò chuyện"
            onPress={() => setListOpen(true)}
            hitSlop={4}
            className="size-9 items-center justify-center rounded-md bg-surface"
          >
            <Menu size={16} color={colors["text-muted"]} />
          </Pressable>
          <AssistantMark size={34} />
          <Text className="flex-1 text-[17px] font-extrabold tracking-[-0.2px] text-text">Trợ lý VFit</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cuộc trò chuyện mới"
            accessibilityState={{ disabled: !currentId || pending }}
            disabled={!currentId || pending}
            onPress={() => open(null)}
            hitSlop={4}
            className={cn("size-9 items-center justify-center rounded-md bg-surface", (!currentId || pending) && "opacity-40")}
          >
            <SquarePen size={16} color={colors["text-muted"]} />
          </Pressable>
        </View>

        <Sheet open={listOpen} onClose={() => setListOpen(false)} label="Các cuộc trò chuyện">
          <ThreadList currentId={currentId} onOpen={open} onNew={() => open(null)} />
        </Sheet>

        {empty ? (
          <ScrollView
            className="flex-1"
            contentContainerClassName="flex-grow items-center justify-center px-2 py-8"
            keyboardShouldPersistTaps="handled"
          >
            <AssistantMark size={64} />
            <Text className="mb-5 mt-4 text-center text-2xl font-extrabold tracking-[-0.5px] text-text">Hỏi gì về buổi tập?</Text>
            <View className="w-full gap-2">
              {SUGGESTIONS.map(({ question, Icon }) => (
                <Pressable
                  key={question}
                  accessibilityRole="button"
                  onPress={() => send(question)}
                  className="flex-row items-center gap-2.5 rounded-lg border border-border bg-surface px-3.5 py-3 active:bg-surface-2"
                >
                  <Icon size={18} color={colors.accent} />
                  <Text className="flex-1 text-sm text-text">{question}</Text>
                  <ChevronRight size={16} color={colors["text-muted"]} />
                </Pressable>
              ))}
            </View>
          </ScrollView>
        ) : (
          <ScrollView
            ref={list}
            className="mt-4 flex-1"
            contentContainerClassName="gap-3.5 pb-2"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            // Tin mới hay ba chấm làm nội dung dài ra: cuộn xuống cuối như web scrollIntoView.
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          >
            {thread.isLoading && <ThreadSkeleton />}
            {thread.isError && !notFound && <ErrorRow text={thread.error.message} />}
            {currentId &&
              messages.map((m) => (
                <MessageRow key={m.id} message={m} threadId={currentId} onPickVideos={pickVideos} mergeInto={mergeInto} />
              ))}
            {currentId &&
              pendingReviews.map((r) => (
                <BotRow key={r.id}>
                  <PendingReviewCard threadId={currentId} review={r} />
                </BotRow>
              ))}
            {waiting.map((v) => (
              <UserBubble key={v.question} text={v.question} />
            ))}
            {waiting.length > 0 && (
              <View accessible accessibilityLabel="Đang trả lời" className="flex-row items-start gap-2.5">
                <AssistantMark />
                <TypingDots />
              </View>
            )}
            {failed && (
              <>
                <UserBubble text={failed.variables.question} />
                <ErrorRow text={failed.error instanceof ApiError ? failed.error.message : "Có lỗi xảy ra, thử lại."} />
              </>
            )}
          </ScrollView>
        )}

        <Composer
          currentId={currentId}
          messages={messages}
          pendingReviews={pendingReviews}
          asking={pending}
          ready={!currentId || thread.isSuccess}
          onAsk={send}
          pickRef={pickRef}
        />
        <Text className="mt-2 text-center text-[11px] text-text-muted">Không thay được bác sĩ hay huấn luyện viên.</Text>
      </View>
    </KeyboardAvoidingView>
  )
}

function UserBubble({ text, videoCount, photo }: { text: string; videoCount?: number | null; photo?: boolean }) {
  const colors = useColors()
  return (
    <View className="max-w-[80%] self-end rounded-[18px] rounded-br-md bg-surface-2 px-3.5 py-2.5">
      {!!videoCount && (
        <View className={cn("flex-row items-center gap-1.5 self-start rounded-full bg-border py-1 pl-2 pr-2.5", !!text && "mb-1.5")}>
          <Film size={14} color={colors.text} />
          <Text className="text-[13px] font-bold text-text" style={{ fontVariant: ["tabular-nums"] }}>
            {videoCount} video
          </Text>
        </View>
      )}
      {photo && (
        <View className={cn("flex-row items-center gap-1.5 self-start rounded-full bg-border py-1 pl-2 pr-2.5", !!text && "mb-1.5")}>
          <ImageIcon size={14} color={colors.text} />
          <Text className="text-[13px] font-bold text-text">Đã gửi một ảnh</Text>
        </View>
      )}
      {!!text && (
        <Text selectable className="text-[15px] leading-[24px] text-text">
          {text}
        </Text>
      )}
    </View>
  )
}

function BotRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <View className="flex-row items-start gap-2.5">
      <AssistantMark />
      <View className={cn("flex-1", className)}>{children}</View>
    </View>
  )
}

/** Lỗi mạng hay máy chủ do app tự hiện: không phải góp ý của máy nên không có nút "cái này sai". */
function ErrorRow({ text }: { text: string }) {
  return (
    <BotRow className="border-l-2 border-danger pl-2.5">
      <Text selectable className="text-[15px] leading-[24px] text-text">
        {text}
      </Text>
    </BotRow>
  )
}

function MessageRow({
  message,
  threadId,
  onPickVideos,
  mergeInto,
}: {
  message: Message
  threadId: string
  onPickVideos: () => void
  mergeInto: string | undefined
}) {
  const colors = useColors()
  if (message.role === "USER")
    return <UserBubble text={message.text} videoCount={message.card?.videoCount} photo={message.card?.kind === "PHOTO"} />
  const card = message.card
  // Thẻ kết quả đứng trước chữ: chữ là nhận xét và câu nhắc nói về chính thẻ đó (mockup khung 3).
  const result = card?.kind === "FORM_CHECK_RESULT" && card.review ? card.review : null
  return (
    <BotRow>
      {result && (
        <FormCheckResultCard review={result} onSendMore={result.id === mergeInto ? onPickVideos : undefined} />
      )}
      {!!message.text && (
        <Text selectable className={cn("text-[15px] leading-[24px] text-text", result && "mt-2.5")}>
          {plainText(message.text)}
        </Text>
      )}
      {card && !result && <CardView card={card} threadId={threadId} messageId={message.id} />}
      {message.sourceTitles.length > 0 && (
        <View className="mt-2 flex-row flex-wrap gap-1.5">
          {message.sourceTitles.map((title) => (
            <View key={title} className="flex-row items-center gap-1 rounded-sm border border-border px-1.5 py-0.5">
              <BookOpen size={12} color={colors["text-muted"]} />
              <Text className="text-[11px] text-text-muted">{title}</Text>
            </View>
          ))}
        </View>
      )}
      {/* Bất biến: mọi góp ý do máy sinh ra có nút "cái này sai". */}
      <View className="mt-1.5">
        <WrongFeedbackButton source={{ assistantMessageId: message.id }} />
      </View>
    </BotRow>
  )
}

function CardView({ card, threadId, messageId }: { card: Card; threadId: string; messageId: string }) {
  switch (card.kind) {
    case "MEAL_IMPACT":
      return card.mealImpact ? <MealImpactCard impact={card.mealImpact} messageId={messageId} threadId={threadId} /> : null
    case "MEAL_PLAN":
      return card.mealPlan ? <MealPlanCard key={card.mealPlan.status} plan={card.mealPlan} messageId={messageId} threadId={threadId} /> : null
    case "EXERCISE_GUIDE":
      return <ExerciseCards cards={card.exercises ?? []} />
    case "EXERCISE_PICK":
      return <ExercisePickCard threadId={threadId} picks={card.picks ?? []} />
    case "FORM_CHECK_START":
      return card.formCheck ? <FormCheckStartCard formCheck={card.formCheck} /> : null
    default:
      return <Text className="mt-2 text-[13px] text-text-muted">Bài hoặc lần chấm của thẻ này không còn.</Text>
  }
}

/** Cùng bố cục cuộc trò chuyện: câu hỏi bên phải, trả lời bên trái. */
function ThreadSkeleton() {
  return (
    <View accessible accessibilityLabel="Đang tải" className="gap-3.5">
      <Skeleton className="h-11 w-3/5 self-end rounded-[18px]" />
      <View className="flex-row items-start gap-2.5">
        <Skeleton className="size-7 rounded-full" />
        <View className="flex-1 gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-32 rounded-lg" />
        </View>
      </View>
    </View>
  )
}

/** Ba chấm nảy lệch nhau 150ms như animate-bounce của web; bật giảm chuyển động thì đứng yên. */
function TypingDots() {
  return (
    <View className="flex-row gap-1 pt-3">
      {[0, 150, 300].map((delay) => (
        <Dot key={delay} delay={delay} />
      ))}
    </View>
  )
}

function Dot({ delay }: { delay: number }) {
  const colors = useColors()
  const translateY = useLoop(600, delay).interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -4, 0] })
  // Style thường thay vì className: NativeWind không gắn class cho Animated.View.
  return (
    <Animated.View
      style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors["text-muted"], transform: [{ translateY }] }}
    />
  )
}
