# Flow20 — Học tiếng Anh B2–C1 trong 20 phút/ngày

Ứng dụng React Native / Expo (SDK 58) cho iOS, thiết kế tối giản theo phong cách tối sâu, kết nối trực tiếp YouTube + Gemini AI, lưu dữ liệu hoàn toàn trên máy để ôn tập ngoại tuyến.

## Cấu trúc chính

- `src/app/` — Các màn hình Expo Router:
  - `index.tsx`: Trang chủ (vòng tròn tiến độ, Streak, dán link YouTube, video/kênh gợi ý)
  - `session.tsx`: Phiên học 20 phút (hoặc Chế độ khẩn cấp 5 phút) với đồng hồ đếm ngược từng mục
  - `lesson/new.tsx`: Lấy phụ đề YouTube tự động hoặc dán transcript thủ công
  - `library.tsx`, `vocab.tsx`, `history.tsx`, `settings.tsx`
- `src/steps/` — 4 mục học: `ReviewStep.tsx` (SRS), `LearnStep.tsx` (từ mới + quiz 30s), `ListenStep.tsx` (nghe-đọc đồng bộ 2 lượt), `ShadowStep.tsx` (vòng lặp A–B + ghi âm so sánh)
- `src/lib/` — `youtube.ts`, `segment.ts`, `gemini.ts`, `srs.ts`, `streak.ts`, `notifications.ts`, `widget.ts`
- `src/data/` — 3 bài học mẫu (20 từ từ transcript thật) + 12 thẻ SRS sẵn sàng ôn ngay
- `targets/widget/` — Widget iOS native bằng SwiftUI (`systemSmall` & `systemMedium`)

## Cách build và cài lên iPhone từ máy Windows

### Cách 1: GitHub Actions miễn phí + Sideloadly / AltStore (Apple ID miễn phí)
1. Tạo repository GitHub và push toàn bộ thư mục dự án lên.
2. Vào tab **Actions** trên GitHub → chọn workflow **Build Unsigned iOS IPA** → bấm **Run workflow**.
   - Nếu Sideloadly báo lỗi App Group / Widget Extension khi ký bằng Apple ID miễn phí, chạy lại workflow và **bỏ chọn `include_widget`**.
3. Tải artifact `Flow20-Release-unsigned-ipa` về máy Windows, giải nén lấy file `.ipa`.
4. Mở **Sideloadly** (hoặc **AltStore**) trên Windows, cắm iPhone vào, chọn file `.ipa` và ký bằng Apple ID của bạn (cần gia hạn lại sau 7 ngày với Apple ID miễn phí).

### Cách 2: EAS Build (nếu có tài khoản Apple Developer trả phí)
```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform ios --profile preview
```
> Nhớ điền `ios.appleTeamId` trong `app.json` nếu build với Widget Extension trên EAS.

## Nhập Gemini API key
Mở app → **Cài đặt** → dán API key từ [Google AI Studio](https://aistudio.google.com/apikey) → bấm **Kiểm tra**.
