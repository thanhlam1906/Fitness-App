import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/api/client"
import { toIso } from "@/features/schedule/utils/weeks"
import type { BodyMetric, BodyMetricSave, Profile, ProfilePatch, Progress } from "@/features/profile/types"

export const profileKey = ["profile"] as const

export const profileQuery = queryOptions({
  queryKey: profileKey,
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
      queryClient.setQueryData(profileKey, profile)
      // Chương trình gợi ý lọc theo thiết bị và số buổi mỗi tuần trong hồ sơ; mức nên ăn ở Thực đơn và Hồ sơ cũng
      // tính từ hồ sơ.
      queryClient.invalidateQueries({ queryKey: ["program-candidates"] })
      queryClient.invalidateQueries({ queryKey: ["meals"] })
      queryClient.invalidateQueries({ queryKey: ["nutrition-settings"] })
    },
  })
}

/**
 * refreshProfile: màn Hồ sơ cần % mỡ do máy chủ tính lại sau khi đổi chiều cao hay vòng. Onboarding để false: nó gửi
 * tiếp PATCH ngay sau, bản tải lại giữa chừng sẽ đè bước vừa lưu.
 */
export function useSaveBodyMetric(refreshProfile = false) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: BodyMetricSave) => api.post<void>("/me/body-metrics", body),
    // Server chỉ trả "đã lưu", mà số vừa nhập chính là số mới nhất: ghép luôn vào hồ sơ và lịch sử cân nặng đang giữ,
    // khỏi chờ tải lại. Cùng luật backend: đo lại trong ngày là ghi đè, chỉ số không gửi thì giữ số cũ.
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
      queryClient.setQueryData<Profile>(profileKey, (p) => p && { ...p, latestBodyMetric: merge(p.latestBodyMetric) })
      queryClient.setQueryData(
        bodyMetricsQuery.queryKey,
        (all) =>
          all && [merge(all.find((m) => m.measuredOn === measuredOn)), ...all.filter((m) => m.measuredOn !== measuredOn)],
      )
      queryClient.invalidateQueries({ queryKey: profileKey, refetchType: refreshProfile ? "active" : "none" })
      queryClient.invalidateQueries({ queryKey: bodyMetricsQuery.queryKey })
      // Mức nên ăn ở Thực đơn và Hồ sơ tính từ cân nặng, chiều cao, số đo vòng.
      queryClient.invalidateQueries({ queryKey: ["meals"] })
      queryClient.invalidateQueries({ queryKey: ["nutrition-settings"] })
    },
  })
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
