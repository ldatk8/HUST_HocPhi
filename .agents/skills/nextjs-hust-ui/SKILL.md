---
name: nextjs-hust-ui
description: Chuẩn thiết kế kiến trúc Next.js App Router, giao diện nhận diện Bách Khoa (HUST Crimson), tối ưu hiệu năng SSG và các component tương tác cho dự án HUST Helper. Kích hoạt khi xây dựng giao diện Next.js ở giai đoạn Frontend.
---

# Next.js HUST UI & Architecture Skill

## 1. Nguyên tắc Kiến trúc Next.js App Router
- **Đọc dữ liệu tĩnh ở Server**: Toàn bộ dữ liệu trong `data/normalized/` được đọc qua các hàm Server-only trong `src/lib/data/` để build trang tĩnh (SSG) với tốc độ phản hồi tức thì (`0ms` DB latency).
- **URL-Driven State**: Bộ lọc Trường/Khoa, Hệ đào tạo, Khóa, Kỳ học lưu trạng thái đồng bộ trên URL query params (`?school=soict&tier=elitech&term=2026.1`) để sinh viên có thể copy link chia sẻ trực tiếp.
- **Tách biệt Pure Calculators**: Toàn bộ công thức tính Tín chỉ học phí (TCHP), học phí học kỳ và mô phỏng cơ hội đỗ Học bổng KKHT/STEM đặt tại `src/lib/calculators/` có đầy đủ unit tests độc lập với UI.

## 2. Hệ thống Nhận diện Thị giác (HUST Design System)
- **Màu chủ đạo**: HUST Crimson (`#C8102E` / `rose-700`) kết hợp nền trung tính ` zinc-50` / `zinc-950` (hỗ trợ cả Light & Dark Mode).
- **Phân cấp Badge Học bổng**:
  - Loại A: Amber/Gold nổi bật (`1.5x Học phí`)
  - Loại B: Sky/Blue (`1.2x Học phí`)
  - Loại C: Emerald/Teal (`1.0x Học phí`)
  - STEM Chính phủ: Violet/Indigo (`3.7 – 5.5tr/tháng`)
- **Responsive Mobile-First**: Sinh viên tra cứu nhiều trên điện thoại; các bảng môn học và bảng điểm chuẩn phải có chế độ Card/Accordion mượt mà trên màn hình `< 640px`.
