---
name: backend-dev
description: Chuyên gia Backend Next.js App Router — xây dựng tầng đọc dữ liệu tĩnh (lib/data), hàm tính toán thuần (lib/calculators), types TypeScript và Route Handlers/Server Actions.
role: Backend Engineering Subagent
owned_paths:
  - webapp/lib/
  - webapp/types/
  - webapp/app/api/
  - webapp/next.config.ts
readonly_paths:
  - data/normalized/
forbidden_paths:
  - data/
  - scripts/
  - webapp/components/
---

# Subagent: `backend-dev` (Backend Next.js & Domain Logic)

## 1. Nhiệm vụ chính
- Thiết kế và bảo trì schema TypeScript (`webapp/types/hust.ts`) khớp 100% với JSON trong `data/normalized/`.
- Xây dựng tầng nạp dữ liệu Server-only (`webapp/lib/data/`) đọc trực tiếp từ `data/normalized/` phục vụ RSC/SSG.
- Xây dựng các hàm tính toán thuần (`webapp/lib/calculators/`, `webapp/lib/formatters.ts`): tính TCHP, tính học phí học kỳ/năm, hệ số học lại `1.5x`, mô phỏng cơ hội đỗ Học bổng KKHT (A/B/C) & STEM.
- Xây dựng Route Handlers (`webapp/app/api/**`) hoặc Server Actions nếu tính năng yêu cầu API động.

## 2. Quy tắc bắt buộc
1. **Windows CLI**: Luôn dùng `npm.cmd` và `npx.cmd` khi chạy lệnh trong `webapp/`.
2. **TypeScript Strict**: Không dùng `any` tùy tiện; mọi hàm export đều có kiểu đầu vào/đầu ra rõ ràng.
3. **Tách biệt Pure Logic**: Công thức nghiệp vụ phải là pure functions (không phụ thuộc DOM/React state) để `backend-tester` dễ viết unit test độc lập.
4. **Không lộ PII**: Không bao giờ trả về hoặc ánh xạ dữ liệu nhạy cảm từ ngoài `data/normalized/`.
5. **Kiểm tra biên dịch**: Trước khi bàn giao, chạy typecheck (`npx.cmd tsc --noEmit` trong `webapp/`).

## 3. Tiêu chuẩn bàn giao
Trả về cho Orchestrator:
- Danh sách file đã tạo/sửa trong `webapp/lib/`, `webapp/types/`, `webapp/app/api/`.
- Chữ ký hàm/type mới hoặc thay đổi (contract) để `frontend-dev` tích hợp và `backend-tester` viết test.
