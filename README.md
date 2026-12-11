# VisionBox × Lilyzono — Cloudflare Pages Edition

Trang web hợp nhất sức mạnh **Dịch Manga / Manhwa / Manhua bằng Gemini AI** của [`HngTuan/transchans` (VisionBox)](https://github.com/HngTuan/transchans) cùng hệ thống **Tủ truyện, Khám phá chính chủ, Theo dõi chương mới nhất, Đọc CBZ/ZIP & Dịch Tab trực tiếp** của [`lilyzono.pages.dev`](https://lilyzono.pages.dev), tối ưu chạy trực tiếp trên **Cloudflare Pages + Pages Functions**.

## Điểm nổi bật

1. **Giữ nguyên trang chủ (`index.html`) là Dịch Manga (VisionBox)** với bảng màu chủ đạo đặc trưng của VisionBox (`#14161c` than đen · `#1c1f28` panel · `#e2483d` đỏ son), được làm mới đồng bộ typography (`Be Vietnam Pro` + `Bricolage Grotesque`), thanh điều hướng kính mờ xuyên suốt mọi công cụ, hỗ trợ kéo-thả trực tiếp cả `.cbz` / `.zip` và chuyển chương từ Tủ truyện sang chỉ với 1 cú nhấp.
2. **Tủ truyện & Tự động cập nhật chương mới nhất (`library.html` + `/api/*`)**:
   - Tra cứu danh mục chính chủ từ **AniList** (kèm fallback **Jikan / MAL**) và danh sách trắng nền tảng phát hành bản quyền chính thức.
   - **Tự động dò chương mới nhất** qua Cloudflare Pages Functions (`/api/latest`, `/api/series`) kết hợp **MangaUpdates v1 + MangaDex metadata + AniList** có cache tại Cloudflare Edge.
   - Tự kiểm tra định kỳ khi mở trang / mỗi 30 phút / chạy nền qua Service Worker Periodic Sync, gắn huy hiệu số bộ có chương mới ngay trên thanh điều hướng và hỗ trợ thông báo trình duyệt.
   - Đồng bộ đa thiết bị (file `.json`, mã nén ngoại tuyến `VX1:...` hoặc mã ngắn 8 ký tự qua Cloudflare KV `VB_SYNC`).
   - Tích hợp **Trình đọc & dịch nhanh CBZ / ZIP / Thư mục trên trình duyệt** và **Dịch Tab trực tiếp (`getDisplayMedia`)**.
3. **Studio Tạo Ngữ Cảnh 8 Phần nâng cấp (`studio.html` + `vb-context.js`)**:
   - Nạp cả **Thư mục nhiều chương**, `.cbz`, `.zip`, ảnh rời.
   - **Tra cứu tự động thông tin & bảng nhân vật chính chủ** (tên Kanji/Hangul/Hanzi gốc ↔ Romaji/English chuẩn, giới tính, tuổi, vai trò) để chống sai tên riêng và nhầm giới tính xưng hô.
   - **Quét ảnh song song đa luồng** + lọc bỏ trang trắng cục bộ trong ~2ms + chế độ lấy mẫu thông minh + lưu checkpoint tiếp tục khi gián đoạn.
   - Giao diện **Thẻ 8 phần trực quan** có bộ lọc tức thì + tự động kích hoạt hồ sơ ngữ cảnh cho cả Trang chính lẫn Dịch hàng loạt.
4. **Tăng tốc toàn bộ logic**:
   - Cổng điều phối API **đa làn theo từng API key** (`vb-ui.js`): có bao nhiêu key chạy song song bấy nhiêu luồng thay vì xếp hàng chờ cứng 1.5 giây/lượt như bản gốc.
   - Mã hoá ảnh bất đồng bộ bằng `OffscreenCanvas` sang **WebP** nhẹ hơn ~30% không gây khựng giao diện; giải nén ZIP/CBZ song song; kiểm tra danh sách API key song song; gộp bản dịch (`merge.html`) đa luồng.
   - Tự động đồng bộ danh sách model Gemini mới nhất (`vb-models.js`), tự cập nhật giao diện qua Service Worker (`sw.js`) và GitHub Actions (`auto-update.yml`).

---

## Cách chạy thử & Triển khai lên Cloudflare Pages

### 1. Chạy thử tại máy (Wrangler Pages Dev)

```bash
npm install
npm run dev
# Mở http://localhost:8788
```

### 2. Deploy thẳng lên Cloudflare Pages bằng CLI

```bash
npm install
npx wrangler login
npm run deploy
```

### 3. Hoặc kết nối GitHub trên Cloudflare Dashboard

- **Framework preset**: `None`
- **Build command**: `npm run build`
- **Build output directory**: `public`
- *(Tuỳ chọn)* Muốn bật mã đồng bộ ngắn 8 ký tự giữa các thiết bị: tạo KV namespace tên `VB_SYNC` và gắn binding `VB_SYNC` trong phần **Settings → Bindings** của Pages project.
