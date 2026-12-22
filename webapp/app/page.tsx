import Link from "next/link";
import { cacheLife } from "next/cache";
import { ArrowRight, BookOpen, Calculator, GitCompareArrows, Layers, ShieldCheck } from "lucide-react";
import { ProgramExplorer } from "@/components/program-explorer";
import { getProgramsMaster } from "@/lib/data/hust-data";

export default async function HomePage() {
  "use cache";
  cacheLife("max");

  const master = await getProgramsMaster();
  const stemCount = master.programs.filter(
    (p) => p.stemEligibility.eligible
  ).length;
  const fullSemesterCount = master.programs.filter(
    (p) => p.curriculumCompleteness === "full_semester_plan"
  ).length;

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-rose-200/80 bg-gradient-to-br from-[#8c0b20] via-[#b80e29] to-[#c8102e] px-6 py-8 text-white shadow-lg sm:px-10 sm:py-10">
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Cập nhật QĐ 12006/QĐ-ĐHBK (Năm học 2026–2027)</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl">
              Chương trình Đào tạo & Học phí 77 Ngành Bách Khoa Hà Nội
            </h1>
            <p className="text-sm leading-relaxed text-rose-100 sm:text-base">
              Tra cứu đầy đủ khung môn học, tín chỉ học tập (TCHT), hệ số quy đổi{" "}
              <strong className="text-white">Tín chỉ học phí (TCHP)</strong> và
              tính trước học phí từng học kỳ cho toàn bộ 10 Trường/Khoa của ĐHBK
              Hà Nội.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/so-sanh"
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-sm font-bold text-white backdrop-blur-xs transition-colors hover:bg-white/25"
            >
              <GitCompareArrows className="h-4 w-4" />
              <span>So sánh 2 / 3 ngành</span>
            </Link>
            <Link
              href="/hoc-phi"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#9e0b22] shadow-sm transition-transform hover:-translate-y-0.5"
            >
              <Calculator className="h-4 w-4" />
              <span>Bảng giá & Quy đổi TCHP</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="relative z-10 mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-rose-100">
              <Layers className="h-3.5 w-3.5" />
              <span>Tổng số ngành / CTĐT</span>
            </div>
            <p className="mt-1 tabular-nums text-xl font-bold sm:text-2xl">
              {master.totalPrograms}
            </p>
            <p className="text-[11px] text-rose-100/90">
              Phủ đủ 10 Trường & Khoa
            </p>
          </div>

          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-rose-100">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Lộ trình theo kỳ</span>
            </div>
            <p className="mt-1 tabular-nums text-xl font-bold sm:text-2xl">
              {fullSemesterCount}/{master.totalPrograms}
            </p>
            <p className="text-[11px] text-rose-100/90">
              Có phân kỳ Kỳ 1 → Kỳ 8+
            </p>
          </div>

          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="text-xs font-medium text-rose-100">
              Đơn giá TCHP 2026–2027
            </div>
            <p className="mt-1 tabular-nums text-xl font-bold sm:text-2xl">
              620k – 1,02M
            </p>
            <p className="text-[11px] text-rose-100/90">
              Chuẩn, ELITECH, Tài năng, QT
            </p>
          </div>

          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="text-xs font-medium text-rose-100">
              Ngành ưu tiên STEM
            </div>
            <p className="mt-1 tabular-nums text-xl font-bold sm:text-2xl">
              {stemCount} ngành
            </p>
            <p className="text-[11px] text-rose-100/90">
              Chính sách hỗ trợ 3,7–5,5M/tháng
            </p>
          </div>
        </div>
      </section>

      {/* Main Filterable Explorer */}
      <ProgramExplorer
        programs={master.programs}
        bySchoolCounts={master.bySchoolCounts}
        byTierCounts={master.byTierCounts}
      />
    </div>
  );
}
