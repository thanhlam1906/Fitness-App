import type { ComponentType, ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { useRouter, type Href } from "expo-router"
import { ChevronRight, Info, KeyRound, ListChecks, Scale, ShieldCheck, TrendingUp, User } from "lucide-react-native"
import { GOALS, labelOf } from "@/features/profile/types"
import { cn } from "@/lib/cn"
import { formatKg } from "@/lib/format"
import { useAuth } from "~/features/auth/components/AuthContext"
import { SectionTitle } from "~/components/SectionTitle"
import { Screen } from "~/components/Screen"
import { Skeleton } from "~/components/ui/Skeleton"
import { useCurrentProgram } from "~/features/program/api/useCurrentProgram"
import { useBodyMetrics, useProfile, useProgress } from "~/features/profile/api/useProfile"
import { useRefreshOnFocus } from "~/lib/focus"
import { setTheme, useColors, useTheme } from "~/lib/theme"
import type { Theme } from "~/theme"

const NUM = { fontVariant: ["tabular-nums" as const] }

/**
 * Tab Cài đặt (doc/design-cai-dat-v1.md, mockup doc/mockup-settings/demo.html) — bản mobile của
 * SettingsPage web: thẻ tóm tắt rồi các dòng mở màn con. Đăng xuất thì guard tự đưa về màn đăng nhập.
 * Khác web: dòng phụ chỉ có khi là số liệu của người dùng, không tả lại tên mục (người dùng chốt 12-25).
 */
export default function SettingsScreen() {
  const { logout } = useAuth()
  const profile = useProfile()
  const program = useCurrentProgram()
  const progress = useProgress(4)
  const metrics = useBodyMetrics()
  // Tóm tắt tiến bộ, cân nặng đổi sau buổi tập hay ở màn con: tab không dựng lại nên tự tải lại.
  useRefreshOnFocus(() => {
    profile.refetch()
    program.refetch()
    progress.refetch()
    metrics.refetch()
  })

  const data = profile.data
  const weight = data?.latestBodyMetric?.weightKg
  const weighIns = metrics.data?.filter((m) => m.weightKg != null).length

  return (
    <Screen>
      <Text className="text-[28px] font-extrabold leading-[34px] tracking-[-0.5px] text-text">Cài đặt</Text>

      <View className="mt-4 flex-row items-center gap-3 rounded-md border border-border bg-surface p-3.5">
        <View className="size-[46px] items-center justify-center rounded-full bg-accent-tint">
          <Text className="text-lg font-extrabold text-accent">{data?.fullName?.trim().charAt(0).toUpperCase() || "?"}</Text>
        </View>
        <View className="flex-1">
          <Text className="text-base font-bold text-text" numberOfLines={1}>
            {data?.fullName || "Tài khoản của bạn"}
          </Text>
          {data || profile.isError ? (
            <ProfileTags
              tags={
                data
                  ? [
                      data.goal && labelOf(GOALS, data.goal),
                      data.sessionsPerWeek != null && `${data.sessionsPerWeek} buổi/tuần`,
                      weight != null && formatKg(weight),
                    ]
                  : []
              }
              empty={data ? "Chưa khai hồ sơ" : "Không tải được hồ sơ"}
            />
          ) : (
            <View accessible accessibilityLabel="Đang tải">
              <Skeleton className="mt-1 h-3 w-40" />
            </View>
          )}
        </View>
      </View>

      <Group title="Tập luyện">
        <Row to="/settings/profile" Icon={User} accent title="Hồ sơ" sub="Cơ thể, cá nhân, dinh dưỡng, tập luyện" />
        <Row
          to={program.data ? "/my-program" : "/program"}
          Icon={ListChecks}
          title="Chương trình"
          sub={
            program.data
              ? program.data.templateName
              : program.isLoading
                ? null
                : "Chưa có chương trình"
          }
        />
        <Row
          to="/settings/progress"
          Icon={TrendingUp}
          title="Tiến bộ"
          sub={progress.data ? `4 tuần qua: ${progress.data.sessionsStarted} buổi` : progress.isLoading ? null : undefined}
        />
        <Row
          to="/settings/weight"
          Icon={Scale}
          title="Lịch sử cân nặng"
          sub={
            weighIns != null
              ? weighIns === 0
                ? "Chưa có lần đo nào"
                : `${weighIns} lần cập nhật`
              : metrics.isLoading
                ? null
                : undefined
          }
        />
      </Group>

      <Group title="Giao diện">
        <ThemePicker />
      </Group>

      <Group title="Khác">
        <Row to="/settings/password" Icon={KeyRound} title="Đổi mật khẩu" />
        <Row to="/settings/privacy" Icon={ShieldCheck} title="Dữ liệu & quyền riêng tư" />
        <Row to="/settings/about" Icon={Info} title="Giới thiệu & điều khoản" />
      </Group>

      <Pressable
        accessibilityRole="button"
        onPress={logout}
        className="mt-6 h-12 w-full items-center justify-center rounded-md border border-border active:bg-surface"
      >
        <Text className="text-[15px] font-bold text-danger">Đăng xuất</Text>
      </Pressable>
    </Screen>
  )
}

/** Mục tiêu, số buổi, cân nặng thành từng thẻ nhỏ thay cho một dòng ghép bằng dấu chấm (12-28). */
function ProfileTags({ tags, empty }: { tags: (string | false | null | undefined)[]; empty: string }) {
  const shown = tags.filter((t): t is string => Boolean(t))
  if (shown.length === 0) return <Text className="mt-0.5 text-xs text-text-muted">{empty}</Text>
  return (
    <View className="mt-1.5 flex-row flex-wrap gap-1">
      {shown.map((t) => (
        <View key={t} className="rounded-sm bg-surface-2 px-1.5 py-px">
          <Text className="text-[11px] font-semibold text-text" style={NUM}>
            {t}
          </Text>
        </View>
      ))}
    </View>
  )
}

const THEMES: { value: Theme; label: string }[] = [
  { value: "den-trang", label: "Đen trắng" },
  { value: "toi", label: "Tối" },
]

/** Như ThemePicker web: hai ô, ô đang chọn tô màu nhấn. Đổi là cả app đổi màu ngay. */
function ThemePicker() {
  const theme = useTheme()
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Giao diện" className="flex-row gap-1.5 p-1.5">
      {THEMES.map((t) => {
        const on = theme === t.value
        return (
          <Pressable
            key={t.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => setTheme(t.value)}
            className={cn("h-10 flex-1 items-center justify-center rounded-sm", on && "bg-accent")}
          >
            <Text className={cn("text-[13px] font-bold", on ? "text-accent-fg" : "text-text-muted")}>{t.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="mt-6">
      <SectionTitle>{title}</SectionTitle>
      <View className="mt-2 overflow-hidden rounded-md border border-border bg-surface">{children}</View>
    </View>
  )
}

function Row({
  to,
  Icon,
  title,
  sub,
  accent = false,
}: {
  to: Href
  Icon: ComponentType<{ color: string; size?: number }>
  title: string
  /** null = đang chờ số liệu, hiện khối mảnh thay chữ. */
  sub?: string | null
  accent?: boolean
}) {
  const colors = useColors()
  const router = useRouter()
  return (
    // Đường kẻ giữa các dòng: viền trên cho mọi dòng, dòng đầu bị khung bo che (divide-y của web).
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(to)}
      className="-mt-px flex-row items-center gap-3 border-t border-border px-3.5 py-3 active:bg-surface-2"
    >
      <View className={cn("size-[34px] items-center justify-center rounded-md", accent ? "bg-accent-tint" : "bg-surface-2")}>
        <Icon size={18} color={accent ? colors.accent : colors.text} />
      </View>
      <View className="flex-1">
        <Text className="text-[15px] font-semibold text-text">{title}</Text>
        {sub === null ? (
          <View accessible accessibilityLabel="Đang tải">
            <Skeleton className="mt-1 h-3 w-32" />
          </View>
        ) : (
          sub && (
            <Text className="text-xs text-text-muted" numberOfLines={1} style={NUM}>
              {sub}
            </Text>
          )
        )}
      </View>
      <ChevronRight size={16} color={colors["text-muted"]} />
    </Pressable>
  )
}
