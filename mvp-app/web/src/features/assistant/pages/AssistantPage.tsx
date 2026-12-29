import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { useMutationState } from "@tanstack/react-query"
import { BookOpen, CalendarDays, ChevronRight, Image as ImageIcon, Menu, SquarePen, TrendingUp, Video } from "lucide-react"
import { ApiError } from "@/api/client"
import { AssistantMark } from "@/components/AssistantMark"
import { Sheet } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { WrongFeedbackButton } from "@/features/feedback/components/WrongFeedbackButton"
import { cn } from "@/lib/cn"
import { getCurrentThread, setCurrentThread, subscribe } from "@/features/assistant/utils/currentThread"
import { ASK_KEY, useAssistant, type AskVariables } from "@/features/assistant/api/useAssistant"
import { useThread } from "@/features/assistant/api/useThreads"
import { Composer } from "@/features/assistant/components/Composer"
import { plainText } from "@/features/assistant/utils/plainText"
import { videoTarget } from "@/features/assistant/utils/videoTarget"
import { ExerciseCards } from "@/features/assistant/components/ExerciseCards"
import { ExercisePickCard } from "@/features/assistant/components/ExercisePickCard"
import { FormCheckResultCard } from "@/features/assistant/components/FormCheckResultCard"
import { FormCheckStartCard } from "@/features/assistant/components/FormCheckStartCard"
import { MealImpactCard } from "@/features/assistant/components/MealImpactCard"
import { MealPlanCard } from "@/features/assistant/components/MealPlanCard"
import { PendingReviewCard } from "@/features/assistant/components/PendingReviewCard"
import { ThreadList } from "@/features/assistant/components/ThreadList"
import type { Card, Message } from "@/features/assistant/types"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
const ICON_BUTTON = cn(
  "relative grid size-9 shrink-0 place-items-center rounded-[var(--radius-md)] bg-[var(--color-surface)] after:absolute after:-inset-1 text-[var(--color-text-muted)] hover:text-[var(--color-text)] disabled:pointer-events-none disabled:opacity-40",
  FOCUS,
)

/** Ba câu mẫu phủ ba loại trợ lý trả lời được: lịch, tiến bộ (tool), kiến thức (tài liệu). */
const SUGGESTIONS = [
  { question: "Tuần này tôi tập gì?", Icon: CalendarDays },
  { question: "4 tuần qua tôi tiến bộ thế nào?", Icon: TrendingUp },
  { question: "RPE là gì?", Icon: BookOpen },
]

/**
 * Màn trợ lý (concept-chatbot-v1.md §12, mockup doc/mockup-tro-ly và doc/mockup-cham-form-chat).
 *
 * Cuộc trò chuyện lưu trên máy chủ (design-cham-form-chat-v1 §5.5): nút danh sách mở lại cuộc cũ kèm cả thẻ, máy
 * này chỉ nhớ cuộc đang mở. Chấm form chạy ngay trong cuộc trò chuyện: thẻ chọn bài, thẻ quay video, thẻ đang chấm,
 * thẻ kết quả.
 *
 * Không SSE (AssistantService.java giải thích: NumberGuard cần câu trả lời đầy đủ mới quyết được giữ hay bỏ) nên có
 * ba chấm "đang trả lời" thay vì chữ chạy dần.
 */
export function AssistantPage() {
  const currentId = useSyncExternalStore(subscribe, getCurrentThread)
  const thread = useThread(currentId)
  const [listOpen, setListOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const pickVideos = () => fileRef.current?.click()
  const ask = useAssistant()
  // Đọc theo mutationKey, không theo ask.isPending: rời trang rồi quay lại lúc câu hỏi cũ chưa có trả lời vẫn thấy
  // đúng là đang chờ (code-reviewer 09-29 #2).
  const asking = useMutationState({
    filters: { mutationKey: ASK_KEY, status: "pending" },
    select: (m) => m.state.variables as AskVariables,
  })
  const waiting = asking.filter((v) => v.threadId === currentId)
  const pending = asking.length > 0
  const failed = ask.isError && ask.variables.threadId === currentId ? ask : null
  const messages = thread.data?.messages ?? []
  const pendingReviews = thread.data?.pendingReviews ?? []
  const empty = !currentId && waiting.length === 0 && !failed
  // Lần chấm mà video gửi ở ô nhập sẽ gộp vào: chỉ thẻ kết quả đó có nút "Gửi thêm video".
  const mergeInto = videoTarget(messages, pendingReviews)?.parentRequestId
  const bottomRef = useRef<HTMLDivElement>(null)

  // Cuộc đang mở đã bị xoá ở tab hay máy khác: về cuộc mới thay vì đứng ở lỗi.
  useEffect(() => {
    if (thread.error instanceof ApiError && thread.error.status === 404) setCurrentThread(null)
  }, [thread.error])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages.length, pendingReviews.length, waiting.length])

  function send(question: string) {
    if (!question || pending) return
    ask.mutate({ question, threadId: currentId })
  }

  function open(id: string | null) {
    setCurrentThread(id)
    setListOpen(false)
  }

  return (
    // Cao đúng một màn trừ lề trên (pt-8) và phần chừa cho thanh tab (pb-28), để ô nhập
    // nằm ngay trên thanh tab thay vì bị đẩy xuống phải cuộn.
    <div className="flex min-h-[calc(100dvh-144px)] flex-col">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label="Các cuộc trò chuyện"
          title="Các cuộc trò chuyện"
          onClick={() => setListOpen(true)}
          className={ICON_BUTTON}
        >
          <Menu className="size-4" aria-hidden />
        </button>
        <AssistantMark size={34} />
        <h1 className="min-w-0 flex-1 text-title-lg font-extrabold tracking-[-0.01em]">Trợ lý VFit</h1>
        <button
          type="button"
          aria-label="Cuộc trò chuyện mới"
          title="Cuộc trò chuyện mới"
          disabled={!currentId || pending}
          onClick={() => open(null)}
          className={ICON_BUTTON}
        >
          <SquarePen className="size-4" aria-hidden />
        </button>
      </div>

      <Sheet open={listOpen} onClose={() => setListOpen(false)} label="Các cuộc trò chuyện">
        <ThreadList currentId={currentId} onOpen={open} onNew={() => open(null)} />
      </Sheet>

      {empty ? (
        <div className="flex flex-1 flex-col items-center justify-center px-2 py-8 text-center">
          <AssistantMark size={64} />
          <h2 className="mt-4 mb-5 text-2xl font-extrabold tracking-[-0.02em]">Hỏi gì về buổi tập?</h2>
          <div className="flex w-full flex-col gap-2">
            {SUGGESTIONS.map(({ question, Icon }) => (
              <button
                key={question}
                type="button"
                onClick={() => send(question)}
                className={cn(
                  "flex items-center gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-3 text-left hover:bg-[var(--color-surface-2)]",
                  FOCUS,
                )}
              >
                <Icon className="size-[18px] shrink-0 text-[var(--color-accent)]" aria-hidden />
                <span className="min-w-0 flex-1 text-sm">{question}</span>
                <ChevronRight className="size-4 shrink-0 text-[var(--color-text-muted)]" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col gap-3.5 overflow-y-auto">
          {thread.isLoading && <ThreadSkeleton />}
          {thread.isError && !(thread.error instanceof ApiError && thread.error.status === 404) && (
            <ErrorRow text={thread.error.message} />
          )}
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
            <div className="flex items-start gap-2.5" role="status" aria-label="Đang trả lời">
              <AssistantMark />
              <div className="flex gap-1 pt-3">
                {[0, 150, 300].map((delay) => (
                  <i
                    key={delay}
                    style={{ animationDelay: `${delay}ms` }}
                    className="size-1.5 animate-bounce rounded-full bg-[var(--color-text-muted)] motion-reduce:animate-none"
                  />
                ))}
              </div>
            </div>
          )}
          {failed && (
            <>
              <UserBubble text={failed.variables.question} />
              <ErrorRow text={failed.error instanceof ApiError ? failed.error.message : "Có lỗi xảy ra, thử lại."} />
            </>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      <Composer
        currentId={currentId}
        messages={messages}
        pendingReviews={pendingReviews}
        asking={pending}
        ready={!currentId || thread.isSuccess}
        onAsk={send}
        fileRef={fileRef}
      />
      <p className="mt-2 text-center text-2xs text-[var(--color-text-muted)]">
        Không thay được bác sĩ hay huấn luyện viên.
      </p>
    </div>
  )
}

function UserBubble({ text, videoCount, photo }: { text: string; videoCount?: number | null; photo?: boolean }) {
  return (
    <div className="max-w-[80%] self-end rounded-[18px] rounded-br-md bg-[var(--color-surface-2)] px-3.5 py-2.5 text-title leading-relaxed">
      {!!videoCount && (
        <span className={cn("num inline-flex items-center gap-1.5 rounded-full bg-[var(--color-border)] py-1 pr-2.5 pl-2 text-meta font-bold", text && "mb-1.5")}>
          <Video className="size-3.5" aria-hidden />
          {videoCount} video
        </span>
      )}
      {photo && (
        <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-[var(--color-border)] py-1 pr-2.5 pl-2 text-meta font-bold", text && "mb-1.5")}>
          <ImageIcon className="size-3.5" aria-hidden />
          Đã gửi một ảnh
        </span>
      )}
      {text && <p className="whitespace-pre-wrap">{text}</p>}
    </div>
  )
}

function BotRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <AssistantMark />
      <div className={cn("min-w-0 flex-1 text-title leading-relaxed", className)}>{children}</div>
    </div>
  )
}

/** Lỗi mạng hay máy chủ do web tự hiện: không phải góp ý của máy nên không có nút "cái này sai". */
function ErrorRow({ text }: { text: string }) {
  return (
    <BotRow className="border-l-2 border-[var(--color-danger)] pl-2.5">
      <p className="whitespace-pre-wrap">{text}</p>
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
      {message.text && <p className={cn("whitespace-pre-wrap", result && "mt-2.5")}>{plainText(message.text)}</p>}
      {card && !result && <CardView card={card} threadId={threadId} messageId={message.id} />}
      {message.sourceTitles.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {message.sourceTitles.map((title) => (
            <span
              key={title}
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-1.5 py-0.5 text-2xs text-[var(--color-text-muted)]"
            >
              <BookOpen className="size-3 flex-none" aria-hidden />
              {title}
            </span>
          ))}
        </div>
      )}
      {/* Bất biến 3: mọi góp ý do máy sinh ra có nút "cái này sai". */}
      <div className="mt-1.5">
        <WrongFeedbackButton source={{ assistantMessageId: message.id }} />
      </div>
    </BotRow>
  )
}

function CardView({ card, threadId, messageId }: { card: Card; threadId: string; messageId: string }) {
  switch (card.kind) {
    case "MEAL_IMPACT":
      return card.mealImpact && <MealImpactCard impact={card.mealImpact} messageId={messageId} threadId={threadId} />
    case "MEAL_PLAN":
      return card.mealPlan && <MealPlanCard key={card.mealPlan.status} plan={card.mealPlan} messageId={messageId} threadId={threadId} />
    case "EXERCISE_GUIDE":
      return <ExerciseCards cards={card.exercises ?? []} />
    case "EXERCISE_PICK":
      return <ExercisePickCard threadId={threadId} picks={card.picks ?? []} />
    case "FORM_CHECK_START":
      return card.formCheck && <FormCheckStartCard formCheck={card.formCheck} />
    default:
      return <p className="mt-2 text-meta text-[var(--color-text-muted)]">Bài hoặc lần chấm của thẻ này không còn.</p>
  }
}

/** Cùng bố cục cuộc trò chuyện: câu hỏi bên phải, trả lời bên trái. */
function ThreadSkeleton() {
  return (
    <div role="status" aria-label="Đang mở cuộc trò chuyện" className="flex flex-col gap-3.5">
      <Skeleton className="h-11 w-3/5 self-end rounded-[18px]" />
      <div className="flex items-start gap-2.5">
        <Skeleton className="size-7 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-32 rounded-[var(--radius-lg)]" />
        </div>
      </div>
    </div>
  )
}
