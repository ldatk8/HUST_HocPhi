# HUST Helper — Project Rules & Multi-Agent Guidelines (`AGENTS.md`)

Tài liệu quy chuẩn bắt buộc cho mọi Agent tham gia dự án **HUST Helper** (Tra cứu Học phí, Chương trình Đào tạo & Điểm Học bổng KKHT/STEM Đại học Bách khoa Hà Nội).

## 1. Môi trường & Công cụ Thực thi (Windows PowerShell)
- **Hệ điều hành**: Windows (PowerShell).
- **Node.js & Package Manager**: Do PowerShell chặn `.ps1` theo `ExecutionPolicy`, **BẮT BUỘC** gọi `npm.cmd` và `npx.cmd` thay vì `npm` / `npx`.
- **Python**: Dùng `python` (Python 3.13) với `encoding="utf-8"` tường minh ở mọi thao tác đọc/ghi tệp JSON/Markdown tiếng Việt.

## 2. Quy tắc Toàn vẹn & Quyền riêng tư Dữ liệu
- **Không chỉnh sửa dữ liệu thô**: Tuyệt đối không sửa hoặc xóa các tệp gốc trong `data/chuong-trinh-dao-tao/`, `data/hoc-bong-kkht/` và `data/extracted/`.
- **Đầu ra chuẩn hóa**: Mọi dữ liệu JSON sạch phục vụ cho ứng dụng Next.js phải được ghi vào `data/normalized/` kèm định dạng UTF-8 (`ensure_ascii=False, indent=2`).
- **Quyền riêng tư Học bổng KKHT (BẮT BUỘC)**:
  - Các tệp JSON trong `data/normalized/scholarships/` phục vụ web **CHỈ** chứa dữ liệu thống kê ẩn danh theo từng `(term, schoolCode, programCode, programName, cohort, tier)` (điểm chuẩn `minGpa`, `medianGpa`, `maxGpa`, `minDrl`, `avgDrl`, `count`, phân phối khoảng GPA).
  - **TUYỆT ĐỐI KHÔNG** xuất `MSSV` hay `Họ và tên` cá nhân sinh viên ra bất kỳ tệp nào trong `data/normalized/` hoặc `src/` hay `public/`.
- **Độ phủ toàn ngành**: Phải đảm bảo phủ đầy đủ toàn bộ các ngành/chương trình đào tạo đại học tuyển sinh của HUST (bao gồm cả các trường/khoa: `soict`, `seee`, `sme`, `scls`, `sem`, `smse`, `fami`, `sep`, `fed`, `sofl`).

## 3. Kiến trúc Next.js (Khi chuyển sang giai đoạn Frontend)
- **Stack chính**: Next.js (App Router), TypeScript (`strict: true`), Tailwind CSS, `shadcn/ui`, `lucide-react`, `recharts`.
- **Server-first**: Ưu tiên React Server Components (RSC) và Static Site Generation (SSG) đọc trực tiếp từ `data/normalized/` thông qua tầng `src/lib/data/`. Chỉ dùng `"use client"` cho bộ lọc tương tác, biểu đồ và máy tính học phí / simulator học bổng.

## 4. Cấu trúc Multi-Agent & Điều phối Subagent (Orchestrator Routing)
Agent chính đóng vai trò **Orchestrator**: tiếp nhận yêu cầu từ người dùng, phân rã công việc và **tự động gọi đúng subagent** được định nghĩa trong `.agents/agents/`. Khi gọi subagent, Orchestrator phải truyền rõ: mục tiêu, tệp liên quan, đường dẫn được phép sửa (`owned_paths`) và tiêu chí nghiệm thu.

### Danh sách Subagent
| Subagent | File định nghĩa | Vai trò | Đường dẫn sở hữu (`owned_paths`) |
| --- | --- | --- | --- |
| `data-etl` | `.agents/agents/data-etl.md` | Tải (crawl/fetch/OCR) & làm sạch, chuẩn hóa dữ liệu HUST | `scripts/` (trừ `validate_data.py`), `data/harvested/`, `data/api/`, `data/normalized/` |
| `data-qa` | `.agents/agents/data-qa.md` | Kiểm định tính chính xác, đối soát số liệu gốc, quét PII | `scripts/validate_data.py` (read-only trên `data/`) |
| `backend-dev` | `.agents/agents/backend-dev.md` | Backend Next.js: data loaders, pure calculators, types, API routes | `webapp/lib/`, `webapp/types/`, `webapp/app/api/`, `webapp/next.config.ts` |
| `frontend-dev` | `.agents/agents/frontend-dev.md` | Frontend Next.js: pages, components, HUST Crimson UI, responsive | `webapp/app/` (trừ `api/`), `webapp/components/`, `webapp/public/` |
| `backend-tester` | `.agents/agents/backend-tester.md` | Sinh & chạy unit/integration test cho backend (edge cases nghiệp vụ HUST) | `webapp/__tests__/`, `webapp/vitest.config.ts` |

### Quy tắc Định tuyến Tự động (Auto-Routing)
1. **Tải / cào / cập nhật / làm sạch dữ liệu** → Gọi `data-etl` → **BẮT BUỘC** gọi tiếp `data-qa` kiểm định (`validate_data.py` exit code `0`). Nếu `data-qa` báo `FAIL`, đẩy lại `data-etl` sửa rồi kiểm định lại.
2. **Kiểm tra / rà soát / đối chiếu dữ liệu** → Gọi trực tiếp `data-qa`.
3. **Thêm hoặc sửa logic tính học phí, học bổng, data loader, types, API** → Gọi `backend-dev` → **BẮT BUỘC** gọi tiếp `backend-tester` để sinh/chạy test kiểm chứng.
4. **Sửa giao diện, trang, component, bộ lọc, biểu đồ, CSS** → Gọi `frontend-dev` (nếu thiếu hàm tính toán hoặc field dữ liệu, gọi `backend-dev` trước rồi mới bàn giao cho `frontend-dev`).
5. **Viết hoặc bổ sung test backend** → Gọi trực tiếp `backend-tester`.
6. **Tính năng full-stack (từ dữ liệu tới UI)** → Chạy theo chuỗi:
   `data-etl` → `data-qa` → `backend-dev` → (song song) `backend-tester` + `frontend-dev`.

### Quy tắc Tách bạch (Isolation)
- Mỗi subagent chỉ được chỉnh sửa tệp trong `owned_paths` của mình; tuyệt đối không vượt sang `forbidden_paths`.
- Subagent kiểm thử (`data-qa`, `backend-tester`) **không tự sửa code/data production** để làm pass test — chỉ báo lỗi cụ thể để Orchestrator giao lại cho `data-etl` hoặc `backend-dev` xử lý.

