# Group-7 Fashion Store

Website thiết kế cửa hàng thời trang (HTML/CSS/JS thuần) kết hợp **Micro-Backend Node.js thuần (0 thư viện ngoài)** lưu dữ liệu ra file JSON, phục vụ trình bày đầy đủ luồng mua sắm từ xem sản phẩm đến đặt hàng và theo dõi lịch sử đơn.

## Tính năng chính

- **Trang chủ & Cửa hàng (`/index.html`):** Hiển thị 12 sản phẩm từ API, lọc theo danh mục (`Tất cả`, `Best Seller`, `Áo`, `Quần`, `Áo khoác`, `Phụ kiện`), tìm kiếm không phân biệt dấu tiếng Việt, thêm sản phẩm vào giỏ.
- **Giỏ hàng (`/web/web.html`):** Đồng bộ giá với API, lưu trạng thái qua `localStorage`, tăng/giảm số lượng, xóa sản phẩm cập nhật tổng tiền tức thì, trạng thái giỏ hàng trống.
- **Thanh toán (`/checkout/checkout.html`):** Kiểm tra dữ liệu đầu vào cả client và server, chọn COD / Online (demo), tự điền thông tin nếu đã đăng nhập, server tự tính tổng tiền và cấp mã đơn hàng (`ORD-YYYYMMDD-XXXX`).
- **Lịch sử đơn hàng (`/orders/orders.html`):** Xem danh sách đơn đã lưu trong `data/orders.json` và lọc "Đơn của tôi" khi đã đăng nhập.
- **Tài khoản (`/account/code.html`):** Đăng ký, đăng nhập, đăng xuất (mật khẩu băm bằng `crypto.scryptSync` + cookie phiên `HttpOnly`).

## Yêu cầu & Cách chạy

Yêu cầu: **Node.js 18+** (không cần chạy `npm install`).

```powershell
# Khởi chạy ứng dụng tại http://localhost:3000
node server.js
```

Mở trình duyệt và truy cập: `http://localhost:3000`

## Chạy kiểm thử tự động

```powershell
node --test tests/server.test.js
```

## Danh sách API

| Method | Endpoint | Mô tả |
|---|---|---|
| `GET` | `/api/health` | Kiểm tra trạng thái server |
| `GET` | `/api/products?q=&category=&bestSeller=` | Lấy & lọc danh sách sản phẩm |
| `GET` | `/api/orders?mine=true` | Lấy danh sách đơn hàng |
| `POST` | `/api/orders` | Tạo đơn hàng mới (server tự tính tổng tiền) |
| `POST` | `/api/auth/register` | Đăng ký tài khoản mới |
| `POST` | `/api/auth/login` | Đăng nhập |
| `GET` | `/api/auth/me` | Lấy thông tin tài khoản đang đăng nhập |
| `POST` | `/api/auth/logout` | Đăng xuất |
