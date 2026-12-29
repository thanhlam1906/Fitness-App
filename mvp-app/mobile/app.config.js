// Mở rộng app.json bằng hai plugin cần giá trị lúc build. Client token Facebook không ghi vào git (repo công khai):
// EAS đọc biến môi trường FACEBOOK_CLIENT_TOKEN khai báo trên expo.dev.
const { AndroidConfig, withAndroidColors, withAndroidColorsNight, withAndroidStyles } = require("expo/config-plugins")

const FACEBOOK_APP_ID = "1796918432442341"

// App có hai giao diện (Đen trắng, Tối): hộp thoại, bàn phím, con trỏ ô nhập của Android phải theo giao diện đang chọn,
// không theo máy. Khi đổi giao diện, src/lib/theme.tsx gọi Appearance.setColorScheme, Android chuyển chế độ ngày/đêm của
// riêng app và đọc bộ màu tương ứng dưới đây (colors.xml cho Đen trắng, colors-night.xml cho Tối). Màu lấy từ src/theme.ts.
const SYSTEM_COLORS = {
  colorAccent: { day: "#111111", night: "#b8ff3c" },
  colorBackgroundFloating: { day: "#ffffff", night: "#14181b" },
}
const colorName = (name) => `vfit_${name}`

const withThemedSystemUi = (config) => {
  const assignColors = (mode) => (c) => {
    for (const [name, value] of Object.entries(SYSTEM_COLORS)) {
      c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, { name: colorName(name), value: value[mode] })
    }
    return c
  }
  config = withAndroidColorsNight(withAndroidColors(config, assignColors("day")), assignColors("night"))
  return withAndroidStyles(config, (c) => {
    for (const name of Object.keys(SYSTEM_COLORS)) {
      c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
        add: true,
        parent: AndroidConfig.Styles.getAppThemeGroup(),
        name,
        value: `@color/${colorName(name)}`,
      })
    }
    return c
  })
}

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
      withThemedSystemUi,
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
