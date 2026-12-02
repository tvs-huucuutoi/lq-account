# LQ Account Tool - UID Bridge (Chrome)

## Cài đặt
1. Tải mã nguồn repository về máy bằng **Code → Download ZIP** trên GitHub.
2. Giải nén file ZIP.
3. Mở Chrome và truy cập `chrome://extensions`.
4. Bật **Developer mode / Chế độ dành cho nhà phát triển**.
5. Chọn **Load unpacked / Tải tiện ích đã giải nén**.
6. Chọn thư mục `chrome-extension` bên trong thư mục vừa giải nén.
7. Mở hoặc tải lại `https://lq-account-tool.onrender.com/garena-check`.

## Sử dụng
1. Tạo danh sách tài khoản trong LQ Account Tool.
2. Mở trang Cộng đồng từ nút trên web.
3. Đăng nhập tài khoản và hoàn tất xác minh do Garena yêu cầu.
4. Khi UID xuất hiện ở phần tên tài khoản trên trang Cộng đồng, tiện ích tự gửi UID về web.
5. Web tự tra cứu, lưu kết quả và chuyển sang dòng tài khoản kế tiếp.

## Lưu ý
- Tiện ích chỉ đọc UID đang hiển thị trong phần tử `.header__user strong`; không đọc hoặc gửi mật khẩu.
- Tiện ích không tự đăng nhập, không vượt CAPTCHA/OTP và không bỏ qua xác minh bảo mật.
- Nếu Garena thay đổi giao diện hoặc vị trí UID, bộ chọn DOM cần được cập nhật.
- Nếu UID không tự nhận, tải lại cả trang Cộng đồng và trang LQ Account Tool, kiểm tra tiện ích đang bật.
