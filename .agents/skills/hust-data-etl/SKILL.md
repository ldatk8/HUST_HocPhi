---
name: hust-data-etl
description: Quy trình chuẩn hóa dữ liệu Chương trình đào tạo (CTĐT), công thức tính Tín chỉ học phí (TCHP) và thống kê ẩn danh Học bổng KKHT / STEM của Đại học Bách khoa Hà Nội (HUST). Sử dụng khi viết script ETL, bóc tách PDF/API/HTML của HUST hoặc kiểm định kho data/normalized/.
---

# HUST Data ETL & Domain Normalization Skill

## 1. Hệ thống Trường / Khoa thuộc HUST (`schoolCode`)
Sử dụng bộ mã đơn vị thống nhất sau trên toàn bộ kho `data/normalized/`:
- `soict`: Trường Công nghệ Thông tin và Truyền thông
- `seee`: Trường Điện – Điện tử
- `sme`: Trường Cơ khí
- `scls`: Trường Hóa và Khoa học Sự sống
- `sem`: Trường Kinh tế
- `smse`: Trường Vật liệu
- `fami`: Khoa Toán – Tin
- `sep`: Khoa Vật lý Kỹ thuật
- `fed`: Khoa Khoa học và Công nghệ Giáo dục
- `sofl`: Khoa Ngoại ngữ
- `fpt`: Khoa Lý luận Chính trị (đơn vị quản lý học phần đại cương SSH/MIL)
- `pe`: Trung tâm Giáo dục Thể chất & Thể thao (đơn vị quản lý học phần PE)

## 2. Công thức Quy đổi Tín chỉ Học phí (TCHP) HUST
Mỗi học phần HUST có định dạng `creditInfo`: `TC(a-b-c-d)` hoặc `a-b-c-d`, trong đó:
- `TC`: Số tín chỉ học tập (`credits`)
- `a`: Giờ Lý thuyết / tuần (`LT`)
- `b`: Giờ Bài tập / Thảo luận / BTL / tuần (`BT`)
- `c`: Giờ Thí nghiệm / Thực hành / Đồ án / tuần (`TN`)
- `d`: Giờ Tự học / tuần (`TH`)

### Quy tắc tính `tuitionCredits` (TCHP chuẩn lần đầu trong kế hoạch):
1. **Học phần thông thường** (có `a, b, c` > 0 và `TC > 0`):
   - Với hệ Chuẩn (`KSCQ`, `CN`, `CNKT`, `CNTH`): hệ số cơ sở quy đổi chuẩn `TCHP = a * 1.0 + b * 1.0 + c * 1.5` (hoặc nhân hệ số chương trình `kLT / 1.5`, `kBT / 1.5`, `kTN / 1.0` khi đối chiếu với cấu hình hệ đào tạo trong `data/api/edu_programs.json`).
   - Lưu ý kiểm chứng thực tế: nếu `a + b + c == 0` nhưng `TC > 0` (ví dụ Đồ án, Thực tập):
     - Thực tập kỹ thuật / cơ sở: `TCHP = TC * 1.5` (hoặc `2.0` tùy nhóm ngành, ghi rõ `calculationRule`).
     - Đồ án môn học / Project (`IT3150`, `IT3930`, `IT3940`...): tính theo `c * 1.5` hoặc `TC * 1.5` – `2.0`.
     - Đồ án / Khóa luận tốt nghiệp: `TCHP = TC * 2.0` – `2.5`.
2. **Học phần Giáo dục Thể chất (`PE*`) & Quốc phòng An ninh (`MIL*`)**:
   - `PE*`: Thường `0` tín chỉ tích lũy CPA hoặc `1(0-0-2-0)` -> tính theo quy định TCHP riêng (~1.5 – 2.0 TCHP/môn).
   - `MIL*`: Thu theo học phí trọn gói GDQP-AN theo quy định từng khóa (ghi chú tách riêng khỏi học phí chuyên ngành).
3. **Khung Học phí Năm học (QĐ 10232/QĐ-ĐHBK 2025–2026 & QĐ 12006/QĐ-ĐHBK 2026–2027)**:
   - Mỗi ngành/chương trình trong `data/normalized/tuition/tuition_programs.json` lưu rõ cả:
     - `yearlyMinVnd`, `yearlyMaxVnd` (hoặc `semesterFeeVnd` với CT Tài năng / Quốc tế)
     - `estimatedUnitPricePerTchpVnd` (đơn giá ước tính / 1 TCHP)
     - `programTier`: `"standard"` | `"elitech"` | `"talent"` | `"dual_degree"` | `"international"`
     - `retakeMultiplier`: `1.5` (học lại / ngoài kế hoạch chuẩn).

## 3. Quy chuẩn Thống kê Ẩn danh Học bổng KKHT (`data/normalized/scholarships/`)
- **Ẩn danh tuyệt đối**: Loại bỏ `MSSV` và `Họ và tên` ngay trong bộ nhớ của parser; chỉ lưu kết quả tổng hợp.
- **3 mức Học bổng KKHT theo Quy định HUST**:
  - **Loại A (Xuất sắc — 1.5x học phí)**: Điều kiện sàn `GPA >= 3.60` và `ĐRL >= 90`.
  - **Loại B (Giỏi — 1.2x học phí)**: Điều kiện sàn `GPA >= 3.20` và `ĐRL >= 80`.
  - **Loại C (Khá — 1.0x học phí)**: Điều kiện sàn `GPA >= 2.50` và `ĐRL >= 65`.
- **Ánh xạ Tên Lớp / Tên Ngành (`class_to_major.json`)**:
  - Mọi tên lớp trong PDF kỳ `2025.1`, `2026.1` (VD: `ICT 02-K68`, `Việt Nhật 04-K68`, `CTTT Data Science & AI 01-K68`, `PFIEV CK hàng không 01-K67`, `ME-LUH 01-K68`, `Dệt May 02-K68`...) và tên ngành kỳ `2020.1`, `2020.2`, `2023.2` phải được chuẩn hóa về `programCode` thống nhất với danh mục ngành HUST, đồng thời giữ lại `majorGroupLabel` để gom nhóm so sánh xuyên suốt các khóa `K61`–`K69`.

## 4. Kiểm định Chất lượng Bắt buộc (`validate_data.py`)
Mọi thay đổi trong `data/normalized/` chỉ được coi là hoàn tất khi `python scripts/validate_data.py` trả về exit code `0`:
- Tổng số suất HB KKHT khớp 100% với bản gốc: `2026.1` = `1532` (1189 A, 276 B, 67 C); `2025.1` = `1309`; `2023.2` = `1636`.
- Không tồn tại bất kỳ trường `mssv`, `studentId`, `fullName` nào trong JSON đầu ra.
- 100% mã ngành tuyển sinh đại học chính quy của HUST có mặt trong danh mục `programs_master.json`.
