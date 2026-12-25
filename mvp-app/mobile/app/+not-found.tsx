import { Text } from "react-native"
import { useRouter } from "expo-router"
import { Screen } from "~/components/Screen"
import { Button } from "~/components/ui/Button"

// Đường dẫn không có trong app: màn tiếng Việt thay cho màn lỗi tiếng Anh của expo-router.
export default function NotFound() {
  const router = useRouter()
  return (
    <Screen>
      <Text className="text-2xl font-extrabold text-text">Không tìm thấy màn này</Text>
      <Button variant="secondary" className="mt-6" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>
        Quay lại
      </Button>
    </Screen>
  )
}
