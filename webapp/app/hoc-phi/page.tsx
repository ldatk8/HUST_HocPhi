import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { BookOpenCheck, ExternalLink, FileText, Info } from "lucide-react";
import { TuitionComparisonTable } from "@/components/tuition-comparison-table";
import { getProgramsMaster, getTuitionSchedule } from "@/lib/data/hust-data";

export const metadata: Metadata = {
  title: "Bảng giá & Quy đổi TCHP",
  description:
    "Tổng hợp mức học phí 2025–2026 (QĐ 10232/QĐ-ĐHBK), 2026–2027 (QĐ 12006/QĐ-ĐHBK), công thức quy đổi Tín chỉ học phí (TCHP) và bảng so sánh 77 ngành ĐHBK Hà Nội.",
};

export default async function TuitionOverviewPage() {
  "use cache";
  cacheLife("max");

  const [master, schedule] = await Promise.all([
    getProgramsMaster(),
    getTuitionSchedule(),
  ]);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#c8102e] ring-1 ring-rose-200">
          <BookOpenCheck className="h-3.5 w-3.5" />
          <span>Căn cứ pháp lý chính thức của ĐH Bách khoa Hà Nội</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Bảng giá Học phí &amp; Quy đổi Tín chỉ Học phí (TCHP)
        </h1>
        <p className="max-w-3xl text-sm text-slate-600 sm:text-base">
          Tổng hợp quy định tính học phí theo số{" "}
          <strong>Tín chỉ học phí (TCHP)</strong> áp dụng cho sinh viên chính
          quy năm học 2025–2026 và 2026–2027 trên toàn bộ 77 chương trình đào
          tạo.
        </p>
      </header>

      {/* Policy Decisions */}
      <section
        aria-label="Các quyết định học phí"
        className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      >
        {schedule.decisions
          .slice()
          .reverse()
          .map((dec) => (
            <article
              key={dec.number}
              className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs ${
                dec.academicYear === "2026-2027"
                  ? "border-[#c8102e]/30 bg-white ring-1 ring-[#c8102e]/10"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-white">
                    <FileText className="h-3.5 w-3.5" />
                    {dec.number}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      dec.academicYear === "2026-2027"
                        ? "bg-rose-100 text-[#9e0b22]"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    Năm học {dec.academicYear}
                  </span>
                </div>
                <p className="mt-3 text-xs font-medium text-slate-500">
                  Ban hành: {dec.date} · Ký bởi {dec.signer}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {dec.summary}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-100 pt-3 text-xs font-semibold">
                {dec.sourceUrl && (
                  <a
                    href={dec.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#c8102e] hover:underline"
                  >
                    <span>Văn bản gốc QĐ {dec.number}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {dec.ctsvUrl && (
                  <a
                    href={dec.ctsvUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline"
                  >
                    <span>Sổ tay CTSV HUST</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </article>
          ))}
      </section>

      {/* Retake / Small Class Note */}
      <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600 sm:text-sm">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#c8102e]" />
        <p>{schedule.tchpFormula.retakeAndSmallClassRules.note}</p>
      </div>

      {/* Interactive Sandbox & 77-Program Table */}
      <TuitionComparisonTable programs={master.programs} />
    </div>
  );
}
