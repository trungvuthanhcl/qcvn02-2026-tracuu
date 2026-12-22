# QCVN 02:2022/BXD (Sửa đổi 01:2026) — Tra cứu Số liệu Điều kiện Tự nhiên Xây dựng

Ứng dụng web tra cứu số liệu điều kiện tự nhiên dùng trong xây dựng theo **Sửa đổi 01:2026 QCVN 02:2022/BXD (Phần 1 & Phần 2)**, tích hợp **Google Maps**, ranh giới địa chính của **34 tỉnh/thành phố – 3.321 xã, phường, đặc khu** và mạng lưới **155 trạm khí tượng** tại Việt Nam.

## Truy cập trực tuyến
- **Web App (GitHub Pages HTTPS)**: https://trungvuthanhcl.github.io/qcvn02-2026-tracuu/

## Dữ liệu tích hợp
### Phần 1 — Số liệu cấp xã (34 tỉnh/TP • 3.321 xã, phường, đặc khu)
- **Bảng 4.1**: Mật độ sét đánh trung bình năm $N_g$ (số lần/km²/năm)
- **Bảng 5.1**: Phân vùng áp lực gió (Vùng I–V), áp lực gió cơ sở $W_0$ (daN/m²), vận tốc gió $V_{3s,50}$ và $V_{10m,50}$ (m/s)
- **Bảng 6.1**: Đỉnh gia tốc nền tham chiếu $a_{gR}$ (chu kỳ lặp 500 năm cho nền loại A)
- **Bảng 6.2**: Phổ phản ứng động đất chu kỳ ngắn $S_S$ và chu kỳ dài $S_1$ (chu kỳ lặp 2.500 năm cho nền loại B)
- **11 bản đồ phân vùng gốc** (Hình 2.1 → Hình 6.3) trích xuất trực tiếp từ quy chuẩn

### Phần 2 — Phụ lục A (155 trạm khí tượng) & Phụ lục B (Hiện tượng cực đoan)
- **Bảng A.1**: Tọa độ & cao độ mạng lưới 155 trạm khí tượng hiển thị trực tiếp trên Google Maps, tự động tìm 3 trạm gần nhất theo tọa độ tra cứu
- **22 bảng khí hậu tháng/năm**: Nhiệt độ (A.2–A.7), Độ ẩm (A.9–A.12), Vận tốc gió (A.15), Bức xạ & Nắng (A.18–A.19, A.22), Mưa & Hiện tượng khí tượng (A.25–A.26, A.28, A.31–A.35) kèm biểu đồ nhiệt–mưa theo tháng
- **Bảng A.16**: Hoa gió 8 hướng & tần suất lặng gió theo tháng/năm (44 trạm đại diện)
- **Bảng A.27**: Lượng mưa lớn nhất trung bình theo thời đoạn 10 phút → 24 giờ (40 trạm)
- **Phụ lục B**: Tần suất bão (B.1), Thống kê 281 cơn bão/ATNĐ (B.3), Phân bố 301 khu vực tố lốc (B.4), 60 trạm lũ lịch sử (B.5) và 566 trận lũ quét (B.6)

## Chạy cục bộ & Xuất bản
```bash
npm install
npm run dev              # Chạy máy chủ phát triển
npm run build            # Build web tĩnh vào thư mục dist/
npm run build:standalone # Xuất 1 file HTML độc lập đa nền tảng
npm run build:win        # Đóng gói ứng dụng Windows Electron (.zip)
```
