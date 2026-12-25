// Mở rộng app.json bằng hai plugin cần giá trị lúc build. Client token Facebook không ghi vào git (repo công khai):
// EAS đọc biến môi trường FACEBOOK_CLIENT_TOKEN khai báo trên expo.dev.
const { AndroidConfig, withAndroidStyles, withMainApplication } = require("expo/config-plugins")

const FACEBOOK_APP_ID = "1796918432442341"

// Mẫu Android của Expo để hình lưới giữ chỗ làm nền lúc app đang mở. Bỏ nó thì màn chờ lấy nền tối của app
// (backgroundColor trong app.json); Android 12 trở lên tự đặt biểu tượng app vào giữa.
const withPlainLaunchScreen = (config) =>
  withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.removeStylesItem({
      xml: c.modResults,
      parent: { name: "Theme.App.SplashScreen", parent: "AppTheme" },
      name: "android:windowBackground",
    })
    return c
  })

// App chỉ có giao diện tối, nhưng máy đang để giao diện sáng thì Android vẫn vẽ hộp thoại trắng và dải sáng sau thanh
// điều hướng ba nút. Ép cả app về chế độ tối ngay lúc khởi động (userInterfaceStyle trong app.json không làm được việc
// này nếu thiếu expo-system-ui), kèm màu nhấn và màu nền hộp thoại của app.
const NIGHT_MODE = "androidx.appcompat.app.AppCompatDelegate"
const SYSTEM_COLORS = { colorAccent: "#b8ff3c", colorBackgroundFloating: "#14181b" }

const withDarkSystemUi = (config) =>
  withMainApplication(
    withAndroidStyles(config, (c) => {
      for (const [name, value] of Object.entries(SYSTEM_COLORS)) {
        c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
          add: true,
          parent: AndroidConfig.Styles.getAppThemeGroup(),
          name,
          value,
        })
      }
      return c
    }),
    (c) => {
      const [before, after] = c.modResults.contents.split("super.onCreate()")
      if (after === undefined) throw new Error("MainApplication.kt của Expo đã đổi, không còn super.onCreate()")
      c.modResults.contents = `${before}super.onCreate()\n    ${NIGHT_MODE}.setDefaultNightMode(${NIGHT_MODE}.MODE_NIGHT_YES)${after}`
      return c
    },
  )

module.exports = ({ config }) => {
  const clientToken = process.env.FACEBOOK_CLIENT_TOKEN
  // Build APK thiếu token thì nút Facebook hỏng âm thầm trên máy người dùng: dừng build ngay cho dễ thấy.
  if (process.env.EAS_BUILD && !clientToken) {
    throw new Error("Thiếu FACEBOOK_CLIENT_TOKEN trong Environment variables của project trên expo.dev")
  }
  return {
    ...config,
    plugins: [
      ...config.plugins,
      withPlainLaunchScreen,
      withDarkSystemUi,
      // Plugin bắt khai iosUrlScheme khi không dùng Firebase. iPhone chưa làm đăng nhập Google (chưa có client iOS),
      // giá trị này chỉ để qua bước kiểm; Android không đọc nó.
      ["@react-native-google-signin/google-signin", { iosUrlScheme: "com.googleusercontent.apps.1096647112849-ios-chua-co" }],
      [
        "react-native-fbsdk-next",
        {
          appID: FACEBOOK_APP_ID,
          clientToken: clientToken ?? "",
          displayName: "VFit",
          scheme: `fb${FACEBOOK_APP_ID}`,
          isAutoInitEnabled: true,
          // Không gửi sự kiện dùng app hay mã quảng cáo cho Facebook: app chỉ cần nút đăng nhập.
          autoLogAppEventsEnabled: false,
          advertiserIDCollectionEnabled: false,
        },
      ],
    ],
  }
}
