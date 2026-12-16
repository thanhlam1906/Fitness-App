# VFit

App tập luyện cho người mới: chọn chương trình từ template có sẵn, tập theo lịch tuần, log
từng set, và một engine **rule-based** điều chỉnh tải cho tuần sau — luôn kèm lý do đọc được.
Cộng thêm chấm form ngay trong trợ lý: người tập gửi video, code đo góc khớp bằng pose estimation và so với
ngưỡng admin đặt; trợ lý chỉ viết nhận xét, không chấm. Trợ lý còn trả lời câu hỏi tập luyện từ kho kiến thức
và nhận ảnh món ăn để ghi vào thực đơn trong ngày.

**Bất biến của dự án:** LLM không quyết định con số nào. Chương trình tập không sinh từ số 0
— nó đến từ template và rule. Mọi thay đổi tải và mọi kết quả chấm form đều lưu kèm lý do
cấu trúc, và đều có nút "góp ý này sai".

## Các thành phần

Codebase nằm trong [`mvp-app/`](mvp-app/).

```
mvp-app/web/         React 19 + Vite       — người dùng và admin, một app, phân quyền theo role
mvp-app/backend/     Java 21 + Spring Boot — API, engine tăng tải, hàng đợi chấm video
mvp-app/analyzer/    Python worker         — đo góc khớp, so ngưỡng, đọc hàng đợi Postgres, KHÔNG nhận HTTP
mvp-app/mobile/      Expo (React Native)   — bản iPhone và Android cho người dùng, gọi cùng API với web
mvp-app/pdf-hybrid/  Python (Docling)      — máy trích PDF cho kho kiến thức trợ lý, chỉ bật khi nạp tài liệu
```

Analyzer và backend nói chuyện qua Postgres và một thư mục clip dùng chung. Analyzer không gọi
backend, backend không gọi analyzer. Web và mobile gọi API của backend.

```
người dùng ──POST clip──▶ backend ──ghi hàng đợi──▶ Postgres ◀───poll──── analyzer
                                                        │                     │
                              GET /reviews/{id} ◀────────┘        chấm → ghi kết quả → XOÁ CLIP
```

## Chạy local

Cần Docker, JDK 21 và Node 22. Mỗi lệnh dưới đây chạy từ gốc repo; backend và web mỗi thứ một cửa sổ.

```bash
docker compose -f mvp-app/docker-compose.yml up -d postgres

cd mvp-app/backend && ./gradlew bootRun          # http://localhost:8080
cd mvp-app/web     && npm install && npm run dev # http://localhost:5173

# Chấm video — chỉ cần khi thử luồng gửi clip
docker compose -f mvp-app/docker-compose.yml --profile tn2 up -d analyzer

# Kho kiến thức trợ lý — chỉ cần khi thả PDF ở màn admin "Kho kiến thức" (file .md không cần)
docker compose -f mvp-app/docker-compose.yml --profile corpus up -d pdf-hybrid
```

Trợ lý cần `OPENAI_API_KEY` trong môi trường của backend. Thiếu key thì các phần khác vẫn chạy.

Flyway tự chạy migration và nạp nội dung mẫu: 20 bài tập, 10 template, 59 món ăn. Bốn bài có sẵn ngưỡng chấm form:
Squat tay không, Squat gánh tạ, Chống đẩy, Lunge lùi. Thư viện thêm 1.308 bài ở trạng thái chưa duyệt; admin
duyệt thì người tập mới thấy.

Đăng ký một tài khoản ở `/register` rồi đi hết onboarding.

Tài khoản admin: đăng ký như thường rồi đổi role trong DB.

```sql
UPDATE users SET role = 'ADMIN' WHERE email = 'you@example.com';
```

## Mobile

Bản mobile có đủ màn người dùng của web. Chấm form trên cả hai là gửi video trong màn Trợ lý (mobile quay hoặc chọn video có sẵn).
Trang quản trị chỉ có trên web.

### Chạy trên iPhone

App mobile chạy trong **Expo Go** tải từ App Store, không cần Mac hay tài khoản Apple trả phí.
Project khoá đúng SDK của Expo Go trên App Store (hiện là SDK 57).

1. Chạy postgres, backend và web như trên (ảnh minh hoạ góc quay lấy từ server web cổng 5173).
2. Máy tính và iPhone cùng một mạng Wi-Fi.
3. Đăng nhập **cùng một tài khoản Expo** ở cả Expo CLI (`npx expo login`) và app Expo Go —
   Expo Go từ SDK 57 bắt buộc khi mở project trên iPhone thật.
4. Chạy Metro, thay `<IP>` bằng IP Wi-Fi của máy tính:

```bash
cd mvp-app/mobile && npm install && REACT_NATIVE_PACKAGER_HOSTNAME=<IP> npx expo start --lan
```

5. Trên iPhone mở Safari, vào `exp://<IP>:8081` rồi chọn mở bằng Expo Go. App tự gọi backend
   ở `http://<IP>:8080`; đặt `EXPO_PUBLIC_API_URL` nếu backend nằm chỗ khác.

### APK cho Android

```bash
cd mvp-app/mobile && npx eas-cli build --platform android --profile apk
```

Build chạy trên máy chủ của Expo, cần tài khoản có quyền với project và biến `FACEBOOK_CLIENT_TOKEN` đặt trên Expo.
Địa chỉ API của bản APK nằm ở `mvp-app/mobile/eas.json`. Đăng nhập Google, Facebook trên mobile chỉ có ở bản Android.

## Test

```bash
cd mvp-app/backend && ./gradlew test        # cần Docker: Testcontainers Postgres, không H2
cd mvp-app/web     && npm test
cd mvp-app/mobile  && npx tsc --noEmit && npx jest   # cần npm install ở cả mvp-app/web

pip install -r mvp-app/analyzer/requirements.txt    # Python 3.12
python mvp-app/analyzer/tests/test_scoring.py
python mvp-app/analyzer/tests/test_pipeline.py
python mvp-app/analyzer/tests/test_worker.py
```

## Triển khai

GitHub Actions chạy test cả bốn phần ở mọi lần push. Push vào `master` thì build image, đưa lên máy thử nghiệm, chờ
duyệt rồi mới lên máy chính. Cấu hình máy chủ ở `mvp-app/docker-compose.prod.yml`, sao lưu ở `mvp-app/backup.sh`,
giám sát Prometheus và Grafana ở `mvp-app/giam-sat/`.

## Cấu hình

| Biến | Thành phần | Mặc định | Ghi chú |
|---|---|---|---|
| `DB_URL` `DB_USER` `DB_PASSWORD` | backend, analyzer | postgres local ở cổng 15432 | |
| `JWT_SECRET` | backend | dev-only | **Bắt buộc đặt ở môi trường thật**, ≥32 byte |
| `OPENAI_API_KEY` | backend | — | Trợ lý và tạo vector cho kho kiến thức |
| `OPENAI_CHAT_MODEL` | backend | `gpt-4o-mini` | |
| `GOOGLE_CLIENT_ID` | backend | — | Thiếu thì nút Google hiện "Sắp có" |
| `FACEBOOK_APP_ID` `FACEBOOK_APP_SECRET` | backend | — | Thiếu một trong hai thì nút Facebook hiện "Sắp có" |
| `CLIP_STORAGE_PATH` | backend, analyzer | `mvp-app/backend/var` | Hai bên phải trỏ CÙNG một thư mục |
| `REVIEW_WEEKLY_LIMIT` | backend | `10` | Lượt gửi clip mỗi 7 ngày |
| `REVIEW_DETECT_WEEKLY_LIMIT` | backend | `20` | Lượt gửi clip chưa kèm bài để nhận bài, mỗi 7 ngày, tính riêng |
| `PDF_HYBRID_URL` | backend | `http://localhost:5002` | Máy trích PDF `pdf-hybrid`; trong compose là `http://pdf-hybrid:5002` |
| `PDF_HYBRID_TIMEOUT` | backend | `PT60M` | Giới hạn mỗi lần gọi máy trích (tối đa 50 trang) |
| `POSE_MODEL` | analyzer | `full` | `lite` khi máy yếu |

Biến còn lại của analyzer: `mvp-app/analyzer/README.md`.

## Video người dùng

Clip được xoá **ngay** sau khi chấm xong, kể cả khi chấm thất bại. Không có endpoint nào
trả về clip — kể cả cho admin. Web admin xem được hồ sơ người dùng, không xem được video.

## Giới hạn hiện tại

- Ngưỡng chấm form nạp sẵn là **số tạm, chưa hiệu chỉnh** trên clip thật. Admin chỉnh lại ở trang "Bài tập và quy chuẩn";
  xem `mvp-app/analyzer/README.md`.
- Bài ngoài bốn bài trên chưa chấm được cho tới khi admin nhập ngưỡng.
- Bản iPhone chạy qua Expo Go, chưa có trên App Store.
