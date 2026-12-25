import { useState, type ReactNode } from "react"
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Path } from "react-native-svg"
import { Eye, EyeOff } from "lucide-react-native"
import { useQuery } from "@tanstack/react-query"
import { Controller, type Control, type FieldValues, type Path as FieldPath } from "react-hook-form"
import type { SocialProvider } from "@/features/auth/types"
import { cn } from "@/lib/cn"
import { FadedImage } from "~/components/FadedImage"
import { Logo } from "~/components/Logo"
import { ScreenScroll } from "~/components/Screen"
import { Input, type InputProps } from "~/components/ui/Input"
import { Label } from "~/components/ui/Label"
import { authApi } from "~/features/auth/api/authApi"
import { useAuth } from "~/features/auth/components/AuthContext"
import { getSocialToken } from "~/features/auth/utils/socialSdk"
import { colors } from "~/theme"

/**
 * Khung chung màn đăng nhập, đăng ký (hướng B, doc/design-ui-m1-v1.md §2). Ảnh chỉ phủ phần đầu
 * rồi chìm vào màu nền: form đăng ký dài cuộn trên nền phẳng, chữ luôn đọc được.
 */
export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: ReactNode
}) {
  const insets = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-bg">
      <FadedImage path="/auth/bg.jpg" height={620} top={0.25} mid={0.7} midAt={0.55} />
      <ScreenScroll
        contentContainerClassName="px-4 pb-10"
        contentContainerStyle={{ paddingTop: insets.top + 24 }}
        keyboardShouldPersistTaps="handled"
      >
        <Logo className="px-1" />
        <Text className="mt-[120px] px-1 text-[28px] font-extrabold leading-[35px] tracking-[-0.56px] text-text">
          {title}
        </Text>
        {subtitle && <Text className="mt-1.5 px-1 text-sm text-text-muted">{subtitle}</Text>}
        <View className="mt-5 rounded-lg border border-glass-border bg-glass p-4">{children}</View>
      </ScreenScroll>
    </KeyboardAvoidingView>
  )
}

const PROVIDERS = [
  { id: "google", name: "Google", Icon: GoogleIcon },
  { id: "facebook", name: "Facebook", Icon: FacebookIcon },
] as const

/**
 * Chỉ bản Android (APK) có thư viện native và client Android đã khai báo ở Google, Facebook; iPhone giữ "Sắp có".
 * Nút nào server chưa cấu hình (thiếu Client ID, App ID) cũng khoá kèm "Sắp có", như bản web. Đăng nhập xong màn
 * login/register tự chuyển vào app khi isAuthenticated đổi; người mới bị cổng onboarding của (app) đưa về /onboarding.
 */
export function SocialButtons() {
  const { data: config } = useQuery({
    queryKey: ["social-config"],
    queryFn: authApi.socialConfig,
    staleTime: Infinity,
    // Để React Query tự thử lại: mở app lúc mạng chập chờn mà lỗi một lần là hai nút kẹt "Sắp có" như chưa có tính năng.
    enabled: Platform.OS === "android",
  })
  const { socialLogin } = useAuth()
  const [busy, setBusy] = useState<SocialProvider | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ids: Record<SocialProvider, string | null> = {
    google: config?.googleClientId ?? null,
    facebook: config?.facebookAppId ?? null,
  }

  async function signIn(provider: SocialProvider) {
    setError(null)
    setBusy(provider)
    try {
      const token = await getSocialToken(provider, ids.google ?? "")
      if (token) await socialLogin(provider, token)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Đăng nhập thất bại")
    } finally {
      setBusy(null)
    }
  }

  return (
    <View>
      <View className="flex-row gap-2.5">
        {PROVIDERS.map(({ id: provider, name, Icon }) => {
          const on = ids[provider] !== null
          return (
            <Pressable
              key={provider}
              accessibilityRole="button"
              accessibilityLabel={on ? `Đăng nhập bằng ${name}` : `${name}, sắp có`}
              accessibilityState={{ disabled: !on || busy !== null, busy: busy === provider }}
              disabled={!on || busy !== null}
              onPress={() => signIn(provider)}
              className={cn(
                "relative h-12 flex-1 flex-row items-center justify-center gap-2 rounded-md border border-border bg-surface",
                (!on || busy !== null) && "opacity-70",
              )}
            >
              {busy === provider ? <ActivityIndicator size="small" color={colors.text} /> : <Icon />}
              <Text className="text-sm font-semibold text-text">{name}</Text>
              {!on && (
                <View className="absolute -top-2 right-2 rounded-full border border-border bg-surface-2 px-1.5">
                  <Text className="text-[10px] font-bold text-text-muted">Sắp có</Text>
                </View>
              )}
            </Pressable>
          )
        })}
      </View>
      {error && (
        <Text accessibilityRole="alert" className="mt-2 text-sm text-danger">
          {error}
        </Text>
      )}
    </View>
  )
}

export function OrDivider({ label }: { label: string }) {
  return (
    <View className="my-5 flex-row items-center gap-3">
      <View className="h-px flex-1 bg-border" />
      <Text className="text-xs text-text-muted">{label}</Text>
      <View className="h-px flex-1 bg-border" />
    </View>
  )
}

export function PasswordInput({ className, ...props }: InputProps) {
  const [shown, setShown] = useState(false)
  return (
    <View className="relative justify-center">
      <Input secureTextEntry={!shown} autoCapitalize="none" className={cn("pr-11", className)} {...props} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        onPress={() => setShown((s) => !s)}
        className="absolute inset-y-0 right-0 w-11 items-center justify-center"
      >
        {shown ? <EyeOff size={20} color={colors["text-muted"]} /> : <Eye size={20} color={colors["text-muted"]} />}
      </Pressable>
    </View>
  )
}

/**
 * Nhãn + ô + lỗi ngay dưới ô: người dùng thấy sai ở đâu mà không phải đọc cả form. Ô nối với
 * react-hook-form qua Controller (TextInput của RN không đăng ký bằng ref như input web).
 */
export function AuthField<T extends FieldValues>({
  control,
  name,
  label,
  error,
  password,
  ...inputProps
}: InputProps & {
  control: Control<T>
  name: FieldPath<T>
  label: string
  error?: string
  password?: boolean
}) {
  const Field = password ? PasswordInput : Input
  return (
    <View className="gap-1.5">
      <Label className="text-[13px] font-semibold">{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Field
            accessibilityLabel={label}
            value={field.value ?? ""}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            invalid={!!error}
            {...inputProps}
          />
        )}
      />
      {error && <Text className="text-[13px] text-danger">{error}</Text>}
    </View>
  )
}

// Màu thương hiệu Google, Facebook: ngoại lệ duy nhất của luật không hardcode hex (giống web).
function GoogleIcon() {
  return (
    <Svg viewBox="0 0 48 48" width={18} height={18}>
      <Path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <Path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <Path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <Path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
      />
    </Svg>
  )
}

function FacebookIcon() {
  return (
    <Svg viewBox="0 0 24 24" width={18} height={18}>
      <Path
        fill="#1877F2"
        d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.05V9.43c0-3.01 1.79-4.67 4.53-4.67 1.31 0 2.69.24 2.69.24v2.95h-1.51c-1.49 0-1.96.93-1.96 1.87v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.09 24 18.1 24 12.07z"
      />
    </Svg>
  )
}
