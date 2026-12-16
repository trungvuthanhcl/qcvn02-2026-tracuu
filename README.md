# QCVN 02:2022/BXD (Sửa đổi 01:2026) — Tra cứu Số liệu Điều kiện Tự nhiên Xây dựng

Ứng dụng web tra cứu số liệu điều kiện tự nhiên dùng trong xây dựng theo **Sửa đổi 01:2026 QCVN 02:2022/BXD**, tích hợp **Google Maps** và ranh giới địa chính của toàn bộ **34 tỉnh/thành phố** và **3.321 xã, phường, đặc khu** tại Việt Nam.

## Truy cập trực tuyến
- **Web App (GitHub Pages)**: https://trungvuthanhcl.github.io/qcvn02-2026-tracuu/

## Dữ liệu tích hợp
- **Bảng 4.1**: Mật độ sét đánh trung bình năm $N_g$ (số lần/km²/năm)
- **Bảng 5.1**: Phân vùng áp lực gió (Vùng I–V), áp lực gió cơ sở $W_0$ (daN/m²), vận tốc gió $V_{3s,50}$ và $V_{10m,50}$ (m/s)
- **Bảng 6.1**: Đỉnh gia tốc nền tham chiếu $a_{gR}$ (chu kỳ lặp 500 năm cho nền loại A)
- **Bảng 6.2**: Phổ phản ứng động đất chu kỳ ngắn $S_S$ và chu kỳ dài $S_1$ (chu kỳ lặp 2.500 năm cho nền loại B)
- **11 bản đồ phân vùng gốc** (Hình 2.1 đến Hình 6.3) trích xuất trực tiếp từ quy chuẩn

## Chạy cục bộ & Xuất bản
```bash
npm install
npm run dev              # Chạy máy chủ phát triển
npm run build            # Build web tĩnh vào thư mục dist/
npm run build:standalone # Xuất 1 file HTML độc lập đa nền tảng
npm run build:win        # Đóng gói ứng dụng Windows Electron (.zip)
```
