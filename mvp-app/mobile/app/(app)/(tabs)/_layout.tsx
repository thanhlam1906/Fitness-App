import { useEffect } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Tabs } from "expo-router"
import { CalendarDays, Settings, Utensils } from "lucide-react-native"
import { AssistantTabIcon } from "~/components/AssistantMark"
import { prefetchOtherTabs } from "~/components/tabData"
import { useColors } from "~/lib/theme"

// Cùng thứ tự, nhãn, icon với UserShell của web. Nhãn tối đa 2 chữ để các tab vừa một hàng;
// icon gánh phần nhận diện, chữ chỉ để khỏi phải đoán icon. Chấm form nằm trong Trợ lý (design-cham-form-chat-v1),
// Thực đơn giữa Lịch và Trợ lý (design-thuc-don-v1 §7).
export default function TabsLayout() {
  const colors = useColors()
  const queryClient = useQueryClient()
  // Tab đang mở tải xong rồi mới gọi cho các tab còn lại, không tranh đường truyền với nó.
  useEffect(() => {
    const timer = setInterval(() => {
      if (queryClient.isFetching() > 0) return
      clearInterval(timer)
      prefetchOtherTabs(queryClient)
    }, 200)
    return () => clearInterval(timer)
  }, [queryClient])

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors["text-muted"],
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="schedule"
        options={{ title: "Lịch", tabBarIcon: ({ color, size }) => <CalendarDays color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="meals"
        options={{ title: "Thực đơn", tabBarIcon: ({ color, size }) => <Utensils color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="assistant"
        options={{ title: "Trợ lý", tabBarIcon: ({ color, size }) => <AssistantTabIcon color={color} size={size} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: "Cài đặt", tabBarIcon: ({ color, size }) => <Settings color={color} size={size} /> }}
      />
    </Tabs>
  )
}
