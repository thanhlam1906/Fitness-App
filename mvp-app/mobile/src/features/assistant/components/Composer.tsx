import { useState, type MutableRefObject } from "react"
import { ActionSheetIOS, Alert, type AlertButton, Platform, Pressable, Text, TextInput, View } from "react-native"
import * as ImagePicker from "expo-image-picker"
import { ArrowRight, Film, Image as ImageIcon, Paperclip, TriangleAlert, X } from "lucide-react-native"
import type { Message } from "@/features/assistant/types"
import { newThreadId } from "@/features/assistant/utils/newThreadId"
import { videoTarget } from "@/features/assistant/utils/videoTarget"
import type { Review } from "@/features/review/types"
import { clipSizeProblem, MAX_CLIP_MB, MAX_TOTAL_MB } from "@/features/review/utils/clipLimits"
import { cn } from "@/lib/cn"
import { ApiError } from "~/api/client"
import { IconText, Notice } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { useSendPhoto } from "~/features/assistant/api/useFoodPhoto"
import { useSubmitClips, type Clip } from "~/features/assistant/api/useSubmitClips"
import { getCurrentThread, setCurrentThread } from "~/features/assistant/utils/currentThread"
import { useColors } from "~/lib/theme"

const MAX_CLIPS = 3
const MAX_SECONDS = 30
// Video chọn từ thư viện: luôn chuyển sang H.264 1080p, vì video iPhone mặc định HEVC/4K vừa nặng vừa có thể vượt
// MAX_CLIP_MB; Passthrough (mặc định) chép nguyên file gốc. iOS bỏ qua preset này khi quay mới, nên camera hạ cỡ
// bằng videoQuality: 720p đủ cho nhận dạng tư thế và 30 giây vẫn dưới MAX_CLIP_MB.
const LIBRARY_EXPORT = ImagePicker.VideoExportPreset.H264_1920x1080
const CAMERA_QUALITY = ImagePicker.UIImagePickerControllerQualityType.IFrame1280x720

type PickedClip = Clip & { seconds: number | null; bytes: number | null }
type PickedPhoto = Clip & { bytes: number | null }

/** Cùng giới hạn với backend (FoodPhotoService.MAX_BYTES). quality < 1 thì iPhone xuất JPEG thay vì HEIC. */
const MAX_PHOTO_MB = 8
const PHOTO_QUALITY = 0.6
const MIXED = "Gửi ảnh hoặc video, không gửi cùng lúc."

/**
 * Ô nhập của trợ lý có nút đính kèm video, bản mobile của Composer web (mockup doc/mockup-nhan-bai-video khung 1b).
 * Bấm kẹp giấy chọn quay mới hay lấy từ thư viện; camera mỗi lần một video nên bấm tiếp để thêm. Có video thì gửi
 * video kèm chữ, bài chọn theo thẻ chấm form gần nhất (videoTarget), không có bài thì máy chỉ nhận bài. Bấm gửi là
 * đồng ý gửi video, không còn ô đồng ý riêng. Cùng nút chụp hay chọn một ảnh món ăn (design-thuc-don-v1 §8.1); ảnh
 * và video không gửi chung một lần.
 */
export function Composer({
  currentId,
  messages,
  pendingReviews,
  asking,
  ready,
  onAsk,
  pickRef,
}: {
  currentId: string | null
  messages: Message[]
  pendingReviews: Review[]
  asking: boolean
  /** Cuộc đang mở đã tải xong: chưa xong thì chưa biết bài đang mở, gửi video lúc đó thành nhận bài oan. */
  ready: boolean
  onAsk: (question: string) => void
  /** Nút "Gửi thêm video" trên thẻ kết quả gọi hàm này để mở đúng lựa chọn quay hay chọn video. */
  pickRef: MutableRefObject<(() => void) | null>
}) {
  const colors = useColors()
  const submit = useSubmitClips()
  const sendPhoto = useSendPhoto()
  const [photo, setPhoto] = useState<PickedPhoto | null>(null)
  const photoTooBig = photo?.bytes != null && photo.bytes > MAX_PHOTO_MB * 1024 * 1024
  const [text, setText] = useState("")
  const [focused, setFocused] = useState(false)
  const [clips, setClips] = useState<PickedClip[]>([])
  const [pickError, setPickError] = useState<string | null>(null)
  const tooLong = clips.some((c) => c.seconds !== null && c.seconds > MAX_SECONDS)
  // Quá cỡ thì máy chủ (hoặc Cloudflare, trên 100 MB) cắt kết nối, người dùng chỉ đọc được câu mất mạng sai lý do.
  const sizeProblem = clipSizeProblem(clips.map((c) => c.bytes))
  const quotaExceeded = submit.error instanceof ApiError && submit.error.status === 429
  // Người dùng tự bấm Huỷ: không phải lỗi, không hiện câu nào.
  const cancelled = submit.error?.name === "AbortError"
  const sentPercent = Math.round(submit.progress * 100)
  const busy = asking || submit.isPending || sendPhoto.isPending
  const blocked = tooLong || sizeProblem !== null || photoTooBig
  const canSend = !busy && (clips.length > 0 ? ready && !blocked : photo ? !blocked : text.trim().length > 0)

  function addClips(assets: ImagePicker.ImagePickerAsset[]) {
    // Bộ chọn ảnh Android cũ không tôn trọng selectionLimit: cắt bớt thì phải nói, không lặng lẽ bỏ.
    if (clips.length + assets.length > MAX_CLIPS) setPickError(`Chọn tối đa ${MAX_CLIPS} video. Đã giữ ${MAX_CLIPS} video đầu.`)
    setClips((prev) => [
      ...prev,
      ...assets.slice(0, MAX_CLIPS - prev.length).map((a, i) => ({
        uri: a.uri,
        name: a.fileName ?? `clip-${prev.length + i + 1}.mov`,
        type: a.mimeType ?? "video/quicktime",
        seconds: a.duration == null ? null : Math.round(a.duration / 1000),
        bytes: a.fileSize ?? null,
      })),
    ])
  }

  async function record() {
    setPickError(null)
    const permission = await ImagePicker.requestCameraPermissionsAsync()
    if (!permission.granted) {
      setPickError("Chưa có quyền dùng camera. Bật trong Cài đặt của máy, hoặc chọn video có sẵn.")
      return
    }
    try {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos"],
        videoMaxDuration: MAX_SECONDS,
        videoQuality: CAMERA_QUALITY,
      })
      if (!result.canceled) addClips(result.assets)
    } catch {
      setPickError("Không mở được camera. Thử lại, hoặc chọn video có sẵn.")
    }
  }

  function addPhoto(asset: ImagePicker.ImagePickerAsset) {
    setPhoto({ uri: asset.uri, name: asset.fileName ?? "anh-mon-an.jpg", type: asset.mimeType ?? "image/jpeg", bytes: asset.fileSize ?? null })
  }

  async function takePhoto() {
    setPickError(null)
    const permission = await ImagePicker.requestCameraPermissionsAsync()
    if (!permission.granted) {
      setPickError("Chưa có quyền dùng camera. Bật trong Cài đặt của máy, hoặc chọn ảnh có sẵn.")
      return
    }
    try {
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: PHOTO_QUALITY })
      if (!result.canceled) addPhoto(result.assets[0])
    } catch {
      setPickError("Không mở được camera. Thử lại, hoặc chọn ảnh có sẵn.")
    }
  }

  async function pickPhoto() {
    setPickError(null)
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: PHOTO_QUALITY })
      if (!result.canceled) addPhoto(result.assets[0])
    } catch {
      setPickError("Không mở được ảnh này. Thử chọn ảnh khác.")
    }
  }

  // Ảnh và video không gửi chung: đang có cái này thì chọn cái kia báo lỗi thay vì lặng lẽ bỏ.
  const video = (go: () => Promise<void>) => () => (photo ? setPickError(MIXED) : void go())
  const image = (go: () => Promise<void>) => () => (clips.length > 0 ? setPickError(MIXED) : void go())

  async function pickFromLibrary() {
    setPickError(null)
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: true,
        selectionLimit: MAX_CLIPS - clips.length,
        videoExportPreset: LIBRARY_EXPORT,
      })
      if (!result.canceled) addClips(result.assets)
    } catch {
      setPickError("Không mở được video này. Thử chọn video khác hoặc quay mới.")
    }
  }

  // Lựa chọn của hệ điều hành: iPhone hiện bảng dưới đáy, Android hiện hộp thoại ba nút.
  function openMenu() {
    if (busy) return
    if (clips.length >= MAX_CLIPS) {
      setPickError(`Chọn tối đa ${MAX_CLIPS} video.`)
      return
    }
    const actions = [video(record), video(pickFromLibrary), image(takePhoto), image(pickPhoto)]
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ["Quay video", "Chọn video từ thư viện", "Chụp ảnh món ăn", "Chọn ảnh món ăn", "Huỷ"], cancelButtonIndex: 4 },
        (i) => actions[i]?.(),
      )
    } else {
      // Hộp thoại Android chỉ hiện tối đa 3 nút: hỏi ảnh hay video trước, rồi mới hỏi nguồn. cancelable: mặc định của
      // React Native là không đóng được bằng nút lùi hay chạm ra ngoài.
      const ask = (title: string, buttons: AlertButton[]) =>
        Alert.alert(title, undefined, [{ text: "Huỷ", style: "cancel" }, ...buttons], { cancelable: true })
      ask("Gửi gì?", [
        {
          text: "Ảnh món ăn",
          onPress: () =>
            ask("Ảnh món ăn", [
              { text: "Chọn từ thư viện", onPress: actions[3] },
              { text: "Chụp ảnh", onPress: actions[2] },
            ]),
        },
        {
          text: "Video",
          onPress: () =>
            ask("Gửi video", [
              { text: "Chọn từ thư viện", onPress: actions[1] },
              { text: "Quay video", onPress: actions[0] },
            ]),
        },
      ])
    }
  }
  pickRef.current = openMenu

  function send() {
    if (!canSend) return
    const note = text.trim()
    if (clips.length === 0 && !photo) {
      setText("")
      onAsk(note)
      return
    }
    // Cuộc mới chưa có id: tự sinh, máy chủ tạo cuộc trò chuyện với đúng id này.
    const threadId = currentId ?? newThreadId()
    if (photo) {
      sendPhoto.mutate(
        { threadId, note, image: { uri: photo.uri, name: photo.name, type: photo.type } },
        {
          onSuccess: () => {
            setPhoto(null)
            setText("")
            if (getCurrentThread() === currentId) setCurrentThread(threadId)
          },
        },
      )
      return
    }
    submit.mutate(
      {
        ...videoTarget(messages, pendingReviews),
        threadId,
        note,
        clips: clips.map(({ uri, name, type }) => ({ uri, name, type })),
      },
      {
        onSuccess: () => {
          setClips([])
          setText("")
          // Người tập đã mở cuộc khác lúc đang gửi thì không kéo họ về.
          if (getCurrentThread() === currentId) setCurrentThread(threadId)
        },
      },
    )
  }

  return (
    <View className="mt-3">
      <View className={cn("rounded-[22px] border bg-surface p-1.5", focused ? "border-accent" : "border-border")}>
        {submit.isPending ? (
          <View className="px-2 pb-2 pt-1">
            <View className="flex-row items-center gap-2">
              <Film size={16} color={colors["text-muted"]} />
              <Text className="flex-1 text-[13px] text-text">Đang gửi {submit.variables.clips.length} video</Text>
              <Text className="text-[13px] font-bold text-text" style={{ fontVariant: ["tabular-nums"] }}>
                {sentPercent}%
              </Text>
              {/* Đủ 100% là máy chủ đã nhận video: Huỷ lúc này không huỷ được, chỉ khiến người dùng tưởng đã huỷ. */}
              <Button variant="ghost" size="sm" onPress={submit.cancel} disabled={submit.progress >= 1}>
                Huỷ
              </Button>
            </View>
            <View
              accessibilityRole="progressbar"
              accessibilityLabel="Đã gửi"
              accessibilityValue={{ min: 0, max: 100, now: sentPercent }}
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"
            >
              <View className="h-full rounded-full bg-accent" style={{ width: `${sentPercent}%` }} />
            </View>
          </View>
        ) : sendPhoto.isPending ? (
          <View className="flex-row items-center gap-2 px-2 pb-2 pt-1">
            <ImageIcon size={16} color={colors["text-muted"]} />
            <Text className="flex-1 text-[13px] text-text">Đang gửi ảnh</Text>
          </View>
        ) : photo ? (
          <View className="flex-row px-1 pb-2 pt-1.5">
            <View className="flex-row items-center gap-1.5 rounded-md bg-surface-2 py-2 pl-2 pr-1">
              <ImageIcon size={14} color={colors["text-muted"]} />
              <Text className="text-xs text-text">Ảnh món ăn</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Bỏ ảnh"
                hitSlop={10}
                onPress={() => setPhoto(null)}
                className="size-6 items-center justify-center"
              >
                <X size={14} color={colors["text-muted"]} />
              </Pressable>
            </View>
          </View>
        ) : (
          clips.length > 0 && (
            <View className="flex-row flex-wrap gap-2 px-1 pb-2 pt-1.5">
              {clips.map((clip, i) => (
                <View key={clip.uri} className="flex-row items-center gap-1.5 rounded-md bg-surface-2 py-2 pl-2 pr-1">
                  <Film size={14} color={colors["text-muted"]} />
                  <Text className="text-xs text-text" style={{ fontVariant: ["tabular-nums"] }}>
                    Video {i + 1}
                    {clip.seconds !== null && <Text className="text-text-muted">  {clip.seconds} giây</Text>}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Bỏ video ${i + 1}`}
                    hitSlop={10}
                    onPress={() => setClips((prev) => prev.filter((_, j) => j !== i))}
                    className="size-6 items-center justify-center"
                  >
                    <X size={14} color={colors["text-muted"]} />
                  </Pressable>
                </View>
              ))}
            </View>
          )
        )}
        <View className="flex-row items-center gap-1.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đính kèm ảnh hoặc video"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={openMenu}
            className={cn("size-[38px] items-center justify-center rounded-full bg-surface-2", busy && "opacity-40")}
          >
            <Paperclip size={18} color={clips.length > 0 || photo ? colors.accent : colors["text-muted"]} />
          </Pressable>
          <TextInput
            accessibilityLabel="Câu hỏi"
            placeholder="Hỏi trợ lý…"
            placeholderTextColor={colors["text-muted"]}
            // py-0: Android cộng đệm dọc mặc định vào ô cao 36px, dòng chữ 24px bị cắt nửa dưới.
            className="h-9 flex-1 py-0 pl-1 text-base text-text"
            value={text}
            onChangeText={setText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            returnKeyType="send"
            onSubmitEditing={send}
            submitBehavior="submit"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gửi"
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            onPress={send}
            className={cn("size-[38px] items-center justify-center rounded-full bg-accent", !canSend && "opacity-40")}
          >
            <ArrowRight size={16} strokeWidth={2.4} color={colors["accent-fg"]} />
          </Pressable>
        </View>
      </View>
      {tooLong && (
        <Notice icon={TriangleAlert} tone="warn" alert className="mt-2">
          Có video quá {MAX_SECONDS} giây. Bỏ video đó rồi quay ngắn hơn.
        </Notice>
      )}
      {sizeProblem === "clip" && (
        <Notice icon={TriangleAlert} tone="warn" alert className="mt-2">
          Có video quá {MAX_CLIP_MB} MB. Bỏ video đó rồi quay ngắn hơn.
        </Notice>
      )}
      {sizeProblem === "total" && (
        <Notice icon={TriangleAlert} tone="warn" alert className="mt-2">
          Tổng các video quá {MAX_TOTAL_MB} MB. Bỏ bớt video hoặc quay ngắn hơn.
        </Notice>
      )}
      {photoTooBig && (
        <Notice icon={TriangleAlert} tone="warn" alert className="mt-2">
          Ảnh tối đa {MAX_PHOTO_MB} MB. Bỏ ảnh đó rồi chọn ảnh khác.
        </Notice>
      )}
      {pickError && <IconText className="mt-2">{pickError}</IconText>}
      {quotaExceeded && (
        <IconText tone="warn" className="mt-2">
          {/* Câu của máy chủ: hết lượt chấm và gửi quá nhiều video chưa rõ bài là hai giới hạn khác nhau. */}
          {submit.error?.message}
        </IconText>
      )}
      {submit.isError && !quotaExceeded && !cancelled && <IconText className="mt-2">{submit.error.message}</IconText>}
      {sendPhoto.isError && <IconText className="mt-2">{sendPhoto.error.message}</IconText>}
    </View>
  )
}
