import { useState } from "react"
import { Pressable, Text, View } from "react-native"
import * as ImagePicker from "expo-image-picker"
import { Film, TriangleAlert, X } from "lucide-react-native"
import { clipSizeProblem, MAX_CLIP_MB, MAX_TOTAL_MB } from "@/features/review/utils/clipLimits"
import { cn } from "@/lib/cn"
import { ApiError } from "~/api/client"
import { IconText, Notice } from "~/components/StatusViews"
import { Button } from "~/components/ui/Button"
import { Checkbox } from "~/components/ui/Checkbox"
import { useSubmitClips, type Clip } from "~/features/assistant/api/useSubmitClips"
import { colors } from "~/theme"

const MAX_CLIPS = 3
const MAX_SECONDS = 30
// Video chọn từ thư viện: luôn chuyển sang H.264 1080p, vì video iPhone mặc định HEVC/4K vừa nặng vừa có thể vượt
// MAX_CLIP_MB; Passthrough (mặc định) chép nguyên file gốc. iOS bỏ qua preset này khi quay mới, nên camera hạ cỡ
// bằng videoQuality: 720p đủ cho nhận dạng tư thế và 30 giây vẫn dưới MAX_CLIP_MB.
const LIBRARY_EXPORT = ImagePicker.VideoExportPreset.H264_1920x1080
const CAMERA_QUALITY = ImagePicker.UIImagePickerControllerQualityType.IFrame1280x720

type PickedClip = Clip & { seconds: number | null; bytes: number | null }

/**
 * Ô đồng ý + quay hoặc chọn video + gửi, bản mobile của ClipUploader web. Khác web: quay bằng camera mỗi lần được
 * một video, nên gom video vào danh sách rồi mới bấm "Gửi chấm". Không có bước gắn góc: analyzer tự nhận góc.
 */
export function ClipPicker({
  exerciseId,
  threadId,
  parentRequestId,
}: {
  exerciseId: string
  threadId: string
  parentRequestId?: string
}) {
  const submit = useSubmitClips()
  const [clips, setClips] = useState<PickedClip[]>([])
  const [optIn, setOptIn] = useState(false)
  const [pickError, setPickError] = useState<string | null>(null)
  const tooLong = clips.some((c) => c.seconds !== null && c.seconds > MAX_SECONDS)
  // Quá cỡ thì máy chủ (hoặc Cloudflare, trên 100 MB) cắt kết nối, người dùng chỉ đọc được câu mất mạng sai lý do.
  const sizeProblem = clipSizeProblem(clips.map((c) => c.bytes))
  const quotaExceeded = submit.error instanceof ApiError && submit.error.status === 429
  // Người dùng tự bấm Huỷ: không phải lỗi, không hiện câu nào.
  const cancelled = submit.error?.name === "AbortError"
  const sentPercent = Math.round(submit.progress * 100)

  function addClips(assets: ImagePicker.ImagePickerAsset[]) {
    const added = assets.slice(0, MAX_CLIPS - clips.length).map((a, i) => ({
      uri: a.uri,
      name: a.fileName ?? `clip-${clips.length + i + 1}.mov`,
      type: a.mimeType ?? "video/quicktime",
      seconds: a.duration == null ? null : Math.round(a.duration / 1000),
      bytes: a.fileSize ?? null,
    }))
    setClips((prev) => [...prev, ...added])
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

  function send() {
    submit.mutate(
      { exerciseId, threadId, parentRequestId, clips: clips.map(({ uri, name, type }) => ({ uri, name, type })) },
      { onSuccess: () => setClips([]) },
    )
  }

  if (submit.isPending) {
    return (
      <View className="mt-3">
        <View className="flex-row items-center gap-2">
          <Film size={16} color={colors["text-muted"]} />
          <Text className="flex-1 text-[13px] text-text">Đang gửi {submit.variables.clips.length} video</Text>
          <Text className="text-[13px] font-bold text-text" style={{ fontVariant: ["tabular-nums"] }}>
            {sentPercent}%
          </Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Đã gửi"
          accessibilityValue={{ min: 0, max: 100, now: sentPercent }}
          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"
        >
          <View className="h-full rounded-full bg-accent" style={{ width: `${sentPercent}%` }} />
        </View>
        {/* Đủ 100% là máy chủ đã nhận video: Huỷ lúc này không huỷ được lần chấm, chỉ khiến người dùng tưởng đã
            huỷ rồi gửi lại, mất thêm một lượt trong tuần. */}
        <View className="mt-2 items-end">
          <Button variant="ghost" size="sm" onPress={submit.cancel} disabled={submit.progress >= 1}>
            Huỷ
          </Button>
        </View>
      </View>
    )
  }

  return (
    <View>
      <Checkbox checked={optIn} onChange={setOptIn} className="mt-3">
        <Text className="flex-1 text-[13px] leading-5 text-text">
          Đồng ý gửi video để chấm. Video bị xoá ngay sau khi chấm.
        </Text>
      </Checkbox>

      {clips.length > 0 && (
        <View className="mt-3 gap-2">
          {clips.map((clip, i) => (
            <View key={clip.uri} className="flex-row items-center gap-2.5 rounded-md bg-surface-2 px-3 py-2.5">
              <Film size={16} color={colors["text-muted"]} />
              <Text className="flex-1 text-sm text-text" numberOfLines={1}>
                Video {i + 1}
                {clip.seconds !== null && <Text className="text-text-muted"> · {clip.seconds} giây</Text>}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Bỏ video ${i + 1}`}
                hitSlop={12}
                onPress={() => setClips((prev) => prev.filter((_, j) => j !== i))}
              >
                <X size={18} color={colors["text-muted"]} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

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
      {pickError && <IconText className="mt-2">{pickError}</IconText>}
      {quotaExceeded && (
        <IconText tone="warn" className="mt-2">
          Bạn đã dùng hết lượt chấm trong 7 ngày qua. Thử lại vào tuần sau.
        </IconText>
      )}
      {submit.isError && !quotaExceeded && !cancelled && <IconText className="mt-2">{submit.error.message}</IconText>}

      {clips.length < MAX_CLIPS && (
        <View className={cn("mt-3 flex-row gap-2", !optIn && "opacity-40")}>
          <Button size="sm" variant={clips.length === 0 ? "primary" : "secondary"} className="flex-1" disabled={!optIn} onPress={record}>
            Quay video
          </Button>
          <Button size="sm" variant="secondary" className="flex-1" disabled={!optIn} onPress={pickFromLibrary}>
            Chọn video
          </Button>
        </View>
      )}
      {clips.length > 0 && (
        <Button className="mt-2" disabled={!optIn || tooLong || sizeProblem !== null} onPress={send}>
          Gửi chấm
        </Button>
      )}
      <Text className="mt-1.5 text-center text-[11px] text-text-muted" style={{ fontVariant: ["tabular-nums"] }}>
        Tối đa {MAX_CLIPS} video, mỗi video {MAX_CLIP_MB} MB, {MAX_SECONDS} giây
      </Text>
    </View>
  )
}
