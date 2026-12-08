<div align="center">

<img src="icons/icon128.png" alt="HANU TKB Preview" width="84" height="84" />

# HANU TKB Preview

**Chrome Extension giúp sinh viên Đại học Hà Nội (HANU) xếp thử thời khoá biểu, phát hiện trùng lịch và xuất lịch học trực tiếp từ cổng đăng ký học phần.**

[![Release](https://img.shields.io/github/v/release/haxvzje/hanu-tkb-extension?label=Release&color=1e66f5)](https://github.com/haxvzje/hanu-tkb-extension/releases/latest)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-1e66f5?logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-40a02b)](#kiến-trúc--quyền-riêng-tư)
[![License: GPL-3.0](https://img.shields.io/github/license/haxvzje/hanu-tkb-extension?color=8839ef)](LICENSE)

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/Ngôn%20ngữ-Tiếng%20Việt-1e66f5?style=for-the-badge" alt="Tiếng Việt" /></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/Language-English-6c6f85?style=for-the-badge" alt="English" /></a>
</p>

<br />

<img src="screenshots/tkb-dark.png" alt="HANU TKB Preview - Dark Mode" width="100%" />

</div>

---

## Tại sao nên dùng HANU TKB Preview?

Mỗi mùa đăng ký tín chỉ ở HANU, việc ngồi dò từng dòng lịch học trên bảng rồi kẻ nháp ra giấy hay Excel rất dễ sót tiết, nhầm tuần hoặc đăng ký trùng giữa buổi lý thuyết và thực hành.

**HANU TKB Preview** gắn trực tiếp một cột nút **Chọn** độc lập vào bảng mở đăng ký trên `dangkyhocphan.hanu.edu.vn` (và vẫn tương thích với `qldt.hanu.edu.vn`). Bạn có thể chọn thử môn học ngay cả khi chưa tới giờ mở đăng ký chính thức — không can thiệp vào hệ thống của trường, mọi dữ liệu đều xử lý local ngay trên trình duyệt.

## Tính năng nổi bật

- **Chọn thử trực tiếp trên cổng đăng ký** — Tự động inject cột `TKB` vào bảng danh sách môn học mở đăng ký trên `dangkyhocphan.hanu.edu.vn` (Mantine UI) lẫn `qldt.hanu.edu.vn`, giữ trạng thái chọn khi chuyển trang hoặc lọc môn.
- **Lọc nhanh môn đã chọn khi vào giờ đăng ký** — Bật công tắc **Lọc môn đã chọn** trong Popup để chỉ hiển thị đúng các dòng (`Mã MH + Nhóm + Tổ`) trong kế hoạch dự kiến, không can thiệp checkbox đăng ký gốc, kèm thanh cảnh báo nổi hiển thị số môn khớp/đã ĐK/chưa thấy và nút **Tắt lọc** tức thì không cần tải lại trang.
- **Extension Popup gọn gàng** — Xem nhanh số môn, tổng tín chỉ, trạng thái trùng lịch, bật/tắt lọc môn, chuyển Theme Mode đồng bộ và mở (hoặc chuyển tới) tab Preview chỉ với 1 bấm.
- **Lưới thời khoá biểu 7 ngày × 14 tiết** — Hiển thị rõ giờ bắt đầu từng tiết theo khung giờ HANU, phân biệt trực quan giữa buổi **Lý thuyết** (viền xanh) và **Thực hành** (viền đỏ), kèm tooltip chi tiết giảng viên, nhóm/tổ và khoảng ngày học.
- **Phát hiện trùng lịch tức thì** — Cảnh báo popup ngay khi chọn nhầm môn trùng thứ, trùng tiết và giao khoảng ngày học; đồng thời highlight ô trùng và hiển thị banner tổng hợp các vị trí xung đột trên tab TKB.
- **Đồng bộ real-time & lưu bền vững** — Tab TKB tự cập nhật ngay lập tức qua `chrome.storage.local` khi bạn chọn hoặc bỏ chọn môn, không bị mất lịch khi đóng trình duyệt.
- **Điều hướng tuần thông minh** — Tự động mở đúng tuần bắt đầu học kỳ nếu hiện tại chưa vào học; hỗ trợ chuyển tuần trước/sau và lọc chính xác từng buổi học theo ngày thực tế.
- **Xuất PDF & sao lưu/chia sẻ JSON** —
  - **Export PDF:** Tự động tìm tuần chứa nhiều môn học nhất, xuất khổ A4 ngang kèm bảng tổng hợp tín chỉ và cảnh báo nếu có môn học ở tuần riêng.
  - **Export / Import JSON:** Lưu phương án xếp lịch ra file `.json` để backup, chuyển máy hoặc gửi cho bạn cùng lớp bấm **Nhập TKB** là mở lên chỉnh tiếp ngay.
- **Catppuccin Light & Dark Mode** — Hỗ trợ 3 chế độ giao diện (**Latte**, **Mocha**, và **System**), responsive gọn gàng từ màn hình rộng (bố cục 2 cột song song) đến cửa sổ chia đôi hoặc màn hình nhỏ.

## Ảnh chụp màn hình

<table>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/tkb.png" alt="Light Mode (Catppuccin Latte)" /><br />
      <sub><b>Light Mode (Catppuccin Latte)</b> — Lưới TKB, sidebar danh sách môn &amp; tooltip</sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/tkb-dark.png" alt="Dark Mode (Catppuccin Mocha)" /><br />
      <sub><b>Dark Mode (Catppuccin Mocha)</b> — Dịu mắt khi xếp lịch ban đêm</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="screenshots/dkmh.png" alt="Trang đăng ký học phần" /><br />
      <sub><b>Cổng đăng ký học phần</b> — Cột <code>TKB</code> độc lập với nút <code>Chọn</code> / <code>Bỏ</code></sub>
    </td>
    <td align="center" width="50%">
      <img src="screenshots/conflict.png" alt="Cảnh báo trùng lịch" /><br />
      <sub><b>Phát hiện trùng lịch</b> — Highlight ô trùng và thanh cảnh báo chi tiết</sub>
    </td>
  </tr>
</table>

<details>
<summary><b>Xem thêm: Modal xuất PDF &amp; JSON</b></summary>
<br />
<p align="center">
  <img src="screenshots/export-modal.png" alt="Export PDF &amp; JSON modal" width="85%" />
</p>
</details>

## Cài đặt

Extension tương thích với mọi trình duyệt nhân Chromium (**Chrome, Edge, Brave, Arc, Cốc Cốc**).

### Cách 1: Tải bản Release (Khuyên dùng)

1. Vào trang [**Releases**](https://github.com/haxvzje/hanu-tkb-extension/releases/latest) và tải file `hanu-tkb-preview-v*.zip` mới nhất.
2. Giải nén file `.zip` ra một thư mục cố định trên máy (không xoá thư mục này sau khi cài).
3. Mở `chrome://extensions` trên thanh địa chỉ trình duyệt.
4. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.
5. Bấm **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục vừa giải nén.

### Cách 2: Cài từ source code

Dự án sử dụng Vanilla JavaScript thuần (**zero-build, 0 dependencies**), không cần cài Node.js hay chạy lệnh build:

```bash
git clone https://github.com/haxvzje/hanu-tkb-extension.git
```

Sau đó mở `chrome://extensions` → bật **Developer mode** → bấm **Load unpacked** → chọn thư mục `hanu-tkb-extension/`.

## Cách sử dụng

1. Đăng nhập vào cổng đăng ký học phần tại [dangkyhocphan.hanu.edu.vn/course-registration/](https://dangkyhocphan.hanu.edu.vn/course-registration/).
2. Ở bảng **Danh sách môn học mở đăng ký**, bấm nút **Chọn** tại cột **TKB** bên trái mỗi môn muốn xếp thử.
   - Nếu môn mới bị trùng lịch với môn đã chọn, trình duyệt sẽ hiện hộp thoại báo rõ môn/tiết bị trùng để bạn quyết định giữ hay bỏ qua.
   - Badge trên icon extension sẽ hiển thị số môn bạn đang chọn.
3. Bấm vào icon **HANU TKB Preview** trên thanh công cụ trình duyệt để mở **Popup điều khiển nhanh**:
   - Xem nhanh tổng số môn, tín chỉ, trạng thái trùng lịch và chuyển đổi giao diện **Light / Dark / System** đồng bộ.
   - Bấm **Mở trang Preview TKB** để xem toàn màn hình thời khoá biểu dự kiến, rê chuột xem chi tiết lớp/giảng viên, **Xuất TKB** (PDF hoặc JSON) hoặc **Nhập TKB** (`.json`).
   - Khi tới giờ đăng ký chính thức, bật công tắc **Lọc môn đã chọn** để bảng mở đăng ký chỉ hiển thị đúng các lớp (**Mã MH + Nhóm + Tổ**) có trong kế hoạch Preview. Nếu một nhóm đã đầy hoặc nằm ở trang phân trang khác, dùng nút **Copy mã** hoặc bấm **Tắt lọc** ngay trên thanh cảnh báo nổi ở góc dưới-phải để xem lại toàn bộ danh sách mà không cần tải lại trang.

## Kiến trúc & Quyền riêng tư

- **100% Local & Privacy-first:** Extension không gửi bất kỳ dữ liệu nào ra server ngoài, không chứa analytics/tracking. Danh sách môn học và tuỳ chọn theme chỉ lưu trong `chrome.storage.local` trên máy của bạn.
- **Quyền tối thiểu (Least Privilege):** Chỉ xin quyền `storage` và `host_permissions` giới hạn trong hai domain chính thức của trường (`dangkyhocphan.hanu.edu.vn`, `qldt.hanu.edu.vn`).
- **Offline-ready:** Bộ icon Font Awesome 7 được đóng gói cục bộ trong `shared/vendor/`, hiển thị và in PDF ổn định kể cả khi không có kết nối CDN.

```text
hanu-tkb-extension/
├── manifest.json          # Chrome Manifest V3 configuration
├── background.js          # Service Worker: badge counter & trạng thái bộ lọc
├── content.js             # Inject nút Chọn, parse DOM, kiểm tra trùng lịch & lọc môn
├── shared/
│   ├── theme.css          # Biến màu Catppuccin Latte/Mocha & style theme switcher
│   ├── theme.js           # Đồng bộ Theme Mode giữa Popup và trang Preview
│   └── vendor/            # Offline Font Awesome 7 assets
├── popup/
│   ├── popup.html         # Giao diện Popup điều khiển nhanh
│   ├── popup.js           # Tóm tắt TKB, mở/focus Preview, bật/tắt lọc môn
│   └── popup.css          # Style Popup đồng bộ Catppuccin
├── preview/
│   ├── preview.html       # Giao diện tab thời khoá biểu dự kiến
│   ├── preview.js         # Grid 7×14, lọc tuần, export/import PDF & JSON, tooltip
│   └── preview.css        # Responsive & print layout cho trang Preview
└── icons/                 # Extension icons (16, 48, 128px)
```

## Đóng góp & Báo lỗi

Nếu bạn gặp lỗi parse lịch học trên một môn cụ thể hoặc giao diện cổng đăng ký thay đổi, hãy mở [Issue](https://github.com/haxvzje/hanu-tkb-extension/issues) kèm đoạn text lịch học mẫu để mình kiểm tra và xử lý nhanh nhất.

Nếu thấy extension hữu ích cho mùa đăng ký tín chỉ, đừng ngại tặng repo một ⭐ **Star** nhé!

## Giấy phép

Phát hành theo giấy phép **GNU GPL v3.0** — xem chi tiết tại [LICENSE](LICENSE).
