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
export function patchProfileOptions(client: QueryClient) {
  return mutationOptions({
    mutationFn: (patch: ProfilePatch) => api.patch<Profile>("/me/profile", patch),
    onSuccess: (profile: Profile) => {
      client.setQueryData(profileQuery.queryKey, profile)
      // Chương trình gợi ý lọc theo thiết bị và số buổi mỗi tuần trong hồ sơ; mức nên ăn ở Thực đơn và Hồ sơ cũng
      // tính từ hồ sơ.
      void client.invalidateQueries({ queryKey: ["program-candidates"] })
      void client.invalidateQueries({ queryKey: ["meals"] })
      void client.invalidateQueries({ queryKey: ["nutrition-settings"] })
    },
  })
}

export function usePatchProfile() {
  return useMutation(patchProfileOptions(useQueryClient()))
}

/**
 * Server chỉ trả "đã lưu", mà số vừa nhập chính là số mới nhất: ghép luôn vào hồ sơ và lịch sử cân nặng đang giữ, khỏi
 * chờ tải lại. Cùng luật backend: đo lại trong ngày là ghi đè, chỉ số không gửi thì giữ số cũ.
 *
 * refreshProfile: màn Hồ sơ cần % mỡ do máy chủ tính lại sau khi đổi chiều cao hay vòng. Onboarding để false: nó gửi
 * tiếp PATCH ngay sau, bản tải lại giữa chừng sẽ đè bước vừa lưu.
 */
export function saveBodyMetricOptions(client: QueryClient, refreshProfile = false) {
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
      void client.invalidateQueries({ queryKey: profileQuery.queryKey, refetchType: refreshProfile ? "active" : "none" })
      void client.invalidateQueries({ queryKey: bodyMetricsQuery.queryKey })
      // Mức nên ăn ở Thực đơn và Hồ sơ tính từ cân nặng, chiều cao, số đo vòng.
      void client.invalidateQueries({ queryKey: ["meals"] })
      void client.invalidateQueries({ queryKey: ["nutrition-settings"] })
    },
  })
}

export function useSaveBodyMetric(refreshProfile = false) {
  return useMutation(saveBodyMetricOptions(useQueryClient(), refreshProfile))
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
