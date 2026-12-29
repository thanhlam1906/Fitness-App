import {
  keepPreviousData,
  mutationOptions,
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { toIso } from "@/features/schedule/utils/weeks"
import type { BodyMetric, BodyMetricSave, Profile, ProfilePatch, Progress } from "@/features/profile/types"
import { api } from "~/api/client"

export const profileQuery = queryOptions({
  queryKey: ["profile"],
  queryFn: () => api.get<Profile>("/me/profile"),
})

export function useProfile(enabled = true) {
  return useQuery({ ...profileQuery, enabled })
}

/**
 * PATCH từng bước (A ở §4 ke-hoach-chi-tiet-chuc-nang-v1.md: "bỏ dở được rồi
 * quay lại tiếp"). Backend trả hồ sơ sau khi sửa nên ghi thẳng vào cache, khỏi
 * gọi lại GET.
 */
export function usePatchProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (patch: ProfilePatch) => api.patch<Profile>("/me/profile", patch),
    onSuccess: (profile) => {
      queryClient.setQueryData(profileQuery.queryKey, profile)
      // Chương trình gợi ý lọc theo thiết bị và số buổi mỗi tuần trong hồ sơ; mức nên ăn ở Thực đơn cũng tính từ hồ sơ.
      void queryClient.invalidateQueries({ queryKey: ["program-candidates"] })
      void queryClient.invalidateQueries({ queryKey: ["meals"] })
    },
  })
}

/**
 * Server chỉ trả "đã lưu", mà số vừa nhập chính là số mới nhất: ghép luôn vào hồ sơ và lịch sử cân nặng đang giữ, khỏi
 * chờ tải lại. Cùng luật backend: đo lại trong ngày là ghi đè, chỉ số không gửi thì giữ số cũ.
 */
export function saveBodyMetricOptions(client: QueryClient) {
  return mutationOptions({
    mutationFn: (body: BodyMetricSave) => api.post<void>("/me/body-metrics", body),
    onSuccess: (_, body) => {
      const measuredOn = toIso(new Date())
      const merge = (old: BodyMetric | null | undefined): BodyMetric => ({
        heightCm: body.heightCm ?? old?.heightCm ?? null,
        weightKg: body.weightKg ?? old?.weightKg ?? null,
        waistCm: body.waistCm ?? old?.waistCm ?? null,
        neckCm: body.neckCm ?? old?.neckCm ?? null,
        hipCm: body.hipCm ?? old?.hipCm ?? null,
        measuredOn,
      })
      client.setQueryData(profileQuery.queryKey, (p) => p && { ...p, latestBodyMetric: merge(p.latestBodyMetric) })
      client.setQueryData(
        bodyMetricsQuery.queryKey,
        (all) =>
          all && [merge(all.find((m) => m.measuredOn === measuredOn)), ...all.filter((m) => m.measuredOn !== measuredOn)],
      )
      // Hồ sơ chỉ đánh dấu cũ: onboarding gửi tiếp PATCH ngay sau đây, bản tải lại giữa chừng sẽ đè bước vừa lưu.
      void client.invalidateQueries({ queryKey: profileQuery.queryKey, refetchType: "none" })
      void client.invalidateQueries({ queryKey: bodyMetricsQuery.queryKey })
      // Mức nên ăn ở Thực đơn tính từ cân nặng, chiều cao.
      void client.invalidateQueries({ queryKey: ["meals"] })
    },
  })
}

export function useSaveBodyMetric() {
  return useMutation(saveBodyMetricOptions(useQueryClient()))
}

/** Mọi lần đo, mới nhất trước — màn Cài đặt › Lịch sử cân nặng. */
export const bodyMetricsQuery = queryOptions({
  queryKey: ["body-metrics"],
  queryFn: () => api.get<BodyMetric[]>("/me/body-metrics"),
})

export function useBodyMetrics() {
  return useQuery(bodyMetricsQuery)
}

/** Màn Cài đặt › Tiến bộ và dòng tóm tắt ở menu. Số do backend tính (ProgressService). */
export const progressQuery = (weeks: number) =>
  queryOptions({
    queryKey: ["progress", weeks],
    queryFn: () => api.get<Progress>(`/me/progress?weeks=${weeks}`),
  })

export function useProgress(weeks: number) {
  // Đổi 4 tuần sang 12 tuần: giữ biểu đồ cũ tới khi có số mới, không nháy về khung chờ.
  return useQuery({ ...progressQuery(weeks), placeholderData: keepPreviousData })
}
