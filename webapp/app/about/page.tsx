import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  FileText,
  GraduationCap,
  HeartHandshake,
  Mail,
  Printer,
  Send,
} from "lucide-react";
import { CopyEmailButton } from "@/components/copy-email-button";

const CONTACT_EMAIL = "langtrongdat2008@gmail.com";
const STUDENT_PROGRAM_URL =
  "https://ctt-sis.hust.edu.vn/Students/StudentProgram.aspx";

export const metadata: Metadata = {
  title: "Giới thiệu",
  description:
    "Thông tin về HUST Helper, lưu ý miễn trừ trách nhiệm dữ liệu tham khảo và cách đóng góp dữ liệu Chương trình đào tạo Đại học Bách khoa Hà Nội.",
};

const CONTRIBUTION_STEPS = [
  {
    step: "1",
    title: "Mở trang Student Program",
    description:
      "Đăng nhập CTTBK • Student Program để hiển thị đầy đủ bảng Chương trình đào tạo của ngành bạn.",
    icon: ExternalLink,
  },
  {
    step: "2",
    title: "Lưu trang thành file PDF",
    description:
      'Nhấn tổ hợp phím Ctrl + P (Cmd + P trên macOS), chọn máy in "Save as PDF" / "Lưu dưới dạng PDF" rồi lưu lại.',
    icon: Printer,
  },
  {
    step: "3",
    title: "Gửi file PDF qua email",
    description:
      "Đính kèm file PDF vừa lưu và gửi tới email bên dưới kèm tên ngành / khóa để mình cập nhật chính xác.",
    icon: Send,
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-[#c8102e]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Quay lại danh mục ngành &amp; CTĐT</span>
        </Link>
      </div>

      {/* Header */}
      <section className="mb-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#c8102e]">
          <GraduationCap className="h-3.5 w-3.5" />
          <span>Về dự án HUST Helper</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Giới thiệu &amp; Đóng góp dữ liệu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
          Công cụ cộng đồng hỗ trợ sinh viên Đại học Bách khoa Hà Nội tra cứu
          chương trình đào tạo, quy đổi tín chỉ học phí (TCHP) và dự tính học
          phí từng học kỳ.
        </p>
      </section>

      <div className="space-y-6">
        {/* 1. Disclaimer Callout */}
        <section
          aria-labelledby="disclaimer-heading"
          className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5 shadow-sm sm:p-6"
        >
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="space-y-1.5">
              <h2
                id="disclaimer-heading"
                className="text-base font-bold text-amber-950 sm:text-lg"
              >
                Lưu ý miễn trừ trách nhiệm
              </h2>
              <p className="text-sm leading-relaxed text-amber-900/90 sm:text-base">
                Mọi thông tin về học phí, chương trình đào tạo và dữ liệu trên
                trang web này chỉ mang tính chất{" "}
                <strong className="font-semibold text-amber-950">
                  tham khảo
                </strong>
                , không thay thế cho các văn bản, thông báo hoặc quyết định
                chính thức từ Đại học Bách khoa Hà Nội. Vui lòng đối chiếu lại
                trên cổng thông tin chính thức của nhà trường trước khi đưa ra
                quyết định học tập hoặc tài chính.
              </p>
            </div>
          </div>
        </section>

        {/* 2. Author Bio */}
        <section
          aria-labelledby="author-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#c8102e] text-white shadow-sm">
              <GraduationCap className="h-6 w-6" />
            </span>
            <div className="space-y-2">
              <h2
                id="author-heading"
                className="text-base font-bold text-slate-900 sm:text-lg"
              >
                Giới thiệu tác giả
              </h2>
              <p className="text-sm leading-relaxed text-slate-700 sm:text-base">
                &ldquo;Mình là Lăng Trọng Đạt - Một sinh viên Bách Khoa, mình
                muốn tạo ra những công cụ có giá trị cho mọi người, mong mọi
                người ủng hộ&rdquo;
              </p>
            </div>
          </div>
        </section>

        {/* 3. Contribution Call-to-Action */}
        <section
          aria-labelledby="contribute-heading"
          className="rounded-2xl border border-rose-200/80 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex items-start gap-3.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#c8102e]">
              <HeartHandshake className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1 space-y-4">
              <div className="space-y-2">
                <h2
                  id="contribute-heading"
                  className="text-base font-bold text-slate-900 sm:text-lg"
                >
                  Hỗ trợ đóng góp &amp; sửa lỗi dữ liệu
                </h2>
                <p className="text-sm leading-relaxed text-slate-700 sm:text-base">
                  Do thông tin mình chỉ góp nhặt và tách ra từ file PDF bằng AI
                  nên có thể có những sai sót. Nếu mọi người thấy ngành học của
                  mình sai thì có thể giúp mình bằng cách tải file pdf (
                  <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-800">
                    Ctrl + P
                  </kbd>
                  ) trên trang{" "}
                  <a
                    href={STUDENT_PROGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#c8102e] underline decoration-[#c8102e]/40 underline-offset-2 hover:decoration-[#c8102e]"
                  >
                    <span>CTTBK • Student Program</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>{" "}
                  rồi gửi qua email cho mình{" "}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="break-all font-semibold text-[#c8102e] underline decoration-[#c8102e]/40 underline-offset-2 hover:decoration-[#c8102e]"
                  >
                    {CONTACT_EMAIL}
                  </a>
                </p>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("[HUST Helper] Đóng góp file PDF CTĐT")}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8102e] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#9e0b22] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c8102e] focus-visible:ring-offset-2 sm:text-sm"
                >
                  <Mail className="h-4 w-4" />
                  <span>Gửi email đóng góp</span>
                </a>
                <CopyEmailButton email={CONTACT_EMAIL} />
                <a
                  href={STUDENT_PROGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-100 sm:text-sm"
                >
                  <FileText className="h-4 w-4" />
                  <span>Mở CTTBK • Student Program</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              {/* Quick 3-step guide */}
              <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
                {CONTRIBUTION_STEPS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.step}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                    >
                      <div className="mb-2 flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#c8102e] text-xs font-bold text-white">
                          {item.step}
                        </span>
                        <Icon className="h-4 w-4 text-slate-500" />
                      </div>
                      <h3 className="text-xs font-bold text-slate-900 sm:text-sm">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {item.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
