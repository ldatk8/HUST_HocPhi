import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cacheLife } from "next/cache";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Building2,
  CalendarClock,
  ChevronDown,
  Clock,
  ExternalLink,
  GitCompareArrows,
  GraduationCap,
  KanbanSquare,
  Wallet,
} from "lucide-react";
import { CurriculumTuitionViewer } from "@/components/curriculum-tuition-viewer";
import { ProgramKkhtSection } from "@/components/program-kkht-section";
import { TuitionFormulaTooltip } from "@/components/tuition-formula-tooltip";
import {
  getProgramCurriculum,
  getProgramKkhtBundle,
  getProgramsMaster,
  getProgramSummaryByCode,
} from "@/lib/data/hust-data";
import {
  cleanCurriculumSummary,
  COMPLETENESS_META,
  extractProgramIntro,
  formatAnnualTuitionRange,
  formatSemesterTuitionRange,
  formatVnd,
  SCHOOL_LABELS,
  TIER_META,
} from "@/lib/formatters";

export async function generateStaticParams() {
  const master = await getProgramsMaster();
  return master.programs.map((p) => ({
    code: p.programCode,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const summary = await getProgramSummaryByCode(code);
  if (!summary) {
    return {
      title: "Không tìm thấy chương trình đào tạo",
    };
  }
  return {
    title: `${summary.programCode} — ${summary.nameVi}`,
    description: `Xem chương trình đào tạo (${summary.totalCredits} TC), danh sách ${summary.curriculumCourseCount} học phần quy đổi TCHP và tính học phí ngành ${summary.nameVi} (${summary.programCode}) ĐHBK Hà Nội.`,
  };
}

export default function MajorDetailPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<MajorDetailSkeleton />}>
      <MajorDetailResolver params={params} />
    </Suspense>
  );
}

async function MajorDetailResolver({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <MajorDetailContent code={code} />;
}

function MajorDetailSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-6 w-48 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-56 animate-pulse rounded-3xl bg-slate-200" />
      <div className="h-96 animate-pulse rounded-2xl bg-slate-200" />
    </div>
  );
}

async function MajorDetailContent({ code }: { code: string }) {
  "use cache";
  cacheLife("max");

  const [summary, curriculum, kkhtBundle] = await Promise.all([
    getProgramSummaryByCode(code),
    getProgramCurriculum(code),
    getProgramKkhtBundle(code),
  ]);

  if (!summary || !curriculum) {
    notFound();
  }

  const tierInfo = TIER_META[curriculum.programTier];
  const completenessInfo =
    COMPLETENESS_META[curriculum.curriculumCompleteness];
  const schoolShort = SCHOOL_LABELS[curriculum.schoolCode]?.short;
  const { intro, targetAudience } = extractProgramIntro(curriculum.overviewText);
  const cleanedSummary = cleanCurriculumSummary(curriculum.curriculumSummaryText);
  const isDualRate =
    curriculum.tuition.billingMode === "tchp" &&
    curriculum.tuition.generalEdUnitPricePerTchp2026Vnd > 0 &&
    curriculum.tuition.generalEdUnitPricePerTchp2026Vnd !==
      curriculum.tuition.unitPricePerTchp2026Vnd;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pb-12">
      {/* Breadcrumb */}
      <nav
        aria-label="Đường dẫn"
        className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500"
      >
        <Link
          href="/"
          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200 transition-colors hover:border-[#c8102e] hover:text-[#c8102e]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Tất cả 77 ngành</span>
        </Link>
        <span>/</span>
        <span>
          {schoolShort} — {curriculum.schoolName}
        </span>
        <span>/</span>
        <span className="font-mono font-bold text-[#c8102e]">
          {curriculum.programCode}
        </span>
      </nav>

      {/* Program Hero Header */}
      <header className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-xl bg-[#c8102e] px-3 py-1 font-mono text-sm font-bold text-white shadow-xs">
                {curriculum.programCode}
              </span>
              {summary.aliases.length > 0 && (
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">
                  Mã khác: {summary.aliases.join(", ")}
                </span>
              )}
              {summary.moetMajorCode && (
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-600">
                  Mã ngành Bộ: {summary.moetMajorCode}
                </span>
              )}
              <span
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${tierInfo.badgeClass}`}
              >
                {tierInfo.label}
              </span>
              <span
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${completenessInfo.badgeClass}`}
                title={completenessInfo.description}
              >
                {completenessInfo.label}
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {curriculum.nameVi}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Building2 className="h-4 w-4 text-[#c8102e]" />
                {curriculum.schoolName}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="h-4 w-4 text-slate-400" />
                Ngôn ngữ: {curriculum.language || "Tiếng Việt"}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="h-4 w-4 text-slate-400" />
                {curriculum.durationYears} năm
              </span>
            </div>
          </div>

          {/* Official Links & Personal Roadmap CTA */}
          <div className="flex flex-wrap gap-2 lg:shrink-0">
            <Link
              href={`/nganh/${curriculum.programCode}/lo-trinh`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#9e0b22]"
            >
              <KanbanSquare className="h-3.5 w-3.5" />
              <span>Sắp xếp lộ trình cá nhân</span>
            </Link>
            <Link
              href={`/thoi-khoa-bieu?program=${curriculum.programCode}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900 bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Xếp TKB kỳ này</span>
            </Link>
            <Link
              href={`/so-sanh?codes=${curriculum.programCode}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-[#9e0b22] transition-colors hover:bg-rose-100"
            >
              <GitCompareArrows className="h-3.5 w-3.5" />
              <span>So sánh ngành</span>
            </Link>
            {curriculum.sourceUrls
              .filter((url) => url.startsWith("http"))
              .slice(0, 2)
              .map((url, idx) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
                >
                  <span>
                    {url.includes("ts.hust.edu.vn")
                      ? "Trang Tuyển sinh HUST"
                      : `Nguồn Trường/Khoa #${idx + 1}`}
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ))}
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9e0b22]">
              <Wallet className="h-4 w-4" />
              <span>Đơn giá TCHP (2026–2027)</span>
            </div>
            <p className="mt-1.5 tabular-nums text-xl font-bold text-slate-900">
              {curriculum.tuition.billingMode === "semester_flat"
                ? "Trọn gói theo kỳ"
                : `${formatVnd(curriculum.tuition.unitPricePerTchp2026Vnd)} / TCHP`}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {curriculum.tuition.billingMode === "semester_flat"
                ? "Áp dụng mức học phí cố định từng học kỳ"
                : isDualRate
                  ? `Khối đại cương (LLCT, GDTC, TA cơ bản): ${formatVnd(curriculum.tuition.generalEdUnitPricePerTchp2026Vnd)}/TCHP`
                  : "Áp dụng thống nhất cho các học phần"}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="text-xs font-semibold text-slate-600">
              Học phí theo CTĐT (QĐ 12006)
            </div>
            <div className="mt-1.5">
              <TuitionFormulaTooltip
                payload={{
                  kind: "program",
                  programCode: curriculum.programCode,
                  programName: curriculum.nameVi,
                  tuition: curriculum.tuition,
                }}
              >
                <span className="tabular-nums text-xl font-bold text-[#c8102e] underline decoration-rose-200 decoration-dotted underline-offset-4">
                  {formatAnnualTuitionRange(
                    curriculum.tuition.yearlyMinVnd,
                    curriculum.tuition.yearlyMaxVnd
                  )}
                </span>
              </TuitionFormulaTooltip>
            </div>
            <p className="mt-1 tabular-nums text-xs text-slate-600">
              TB{" "}
              <strong className="text-slate-800">
                {formatVnd(
                  curriculum.tuition.computed?.avgYearVnd ??
                    curriculum.tuition.yearlyMinVnd
                )}
              </strong>
              /năm ·{" "}
              {formatSemesterTuitionRange(
                curriculum.tuition.semesterMinVnd,
                curriculum.tuition.semesterMaxVnd
              )}
              {curriculum.tuition.partnerFeePerYearVnd > 0 &&
                ` · gồm ${formatVnd(curriculum.tuition.partnerFeePerYearVnd)}/năm phí ĐT`}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <BookOpen className="h-4 w-4 text-slate-500" />
              <span>Khối lượng tốt nghiệp</span>
            </div>
            <p className="mt-1.5 tabular-nums text-xl font-bold text-slate-900">
              {curriculum.totalCredits} TCHT
            </p>
            <p className="mt-1 tabular-nums text-xs text-slate-600">
              Đang lập bảng {curriculum.courseCount} học phần (ước tính{" "}
              {summary.estimatedAvgTchpPerYear} TCHP/năm)
            </p>
          </div>

          <div
            className={`rounded-2xl border p-4 ${
              curriculum.stemEligibility.eligible
                ? "border-emerald-200 bg-emerald-50/60"
                : "border-slate-200 bg-slate-50/80"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Award
                className={`h-4 w-4 ${
                  curriculum.stemEligibility.eligible
                    ? "text-emerald-600"
                    : "text-slate-400"
                }`}
              />
              <span>Chính sách Học bổng</span>
            </div>
            {curriculum.stemEligibility.eligible ? (
              <>
                <p className="mt-1.5 text-base font-bold text-emerald-800">
                  Thuộc diện Ưu tiên STEM
                </p>
                <p className="mt-1 tabular-nums text-xs text-emerald-700">
                  Sinh hoạt phí dự kiến{" "}
                  <strong>
                    {formatVnd(curriculum.stemEligibility.stipendMonthlyVnd)}
                  </strong>
                  /tháng (10 tháng/năm)
                </p>
              </>
            ) : (
              <>
                <p className="mt-1.5 text-base font-bold text-slate-800">
                  Xét Học bổng KKHT HUST
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {kkhtBundle ? (
                    <a
                      href="#hoc-bong-kkht"
                      className="font-semibold text-[#c8102e] hover:underline"
                    >
                      Có dữ liệu KKHT {kkhtBundle.program.terms.length} kỳ — Xem
                      biểu đồ ↓
                    </a>
                  ) : (
                    "Theo quỹ 8% học phí của Đại học Bách khoa Hà Nội"
                  )}
                </p>
              </>
            )}
          </div>
        </div>

        {/* Collapsible Intro & Core Blocks Overview */}
        {(intro || cleanedSummary) && (
          <details className="group mt-5 rounded-2xl border border-slate-200 bg-slate-50/60">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-semibold text-slate-700 hover:text-[#c8102e]">
              <span>Giới thiệu ngành &amp; Khối kiến thức đặc trưng</span>
              <ChevronDown className="h-4 w-4 -rotate-90 transition-transform group-open:rotate-0" />
            </summary>
            <div className="space-y-3 border-t border-slate-200/80 px-4 py-3.5 text-xs leading-relaxed text-slate-600 sm:text-sm">
              {intro && <p>{intro}</p>}
              {targetAudience && (
                <p>
                  <strong className="text-slate-800">Đối tượng phù hợp: </strong>
                  {targetAudience}
                </p>
              )}
              {cleanedSummary && (
                <p>
                  <strong className="text-slate-800">
                    Nội dung chương trình:{" "}
                  </strong>
                  {cleanedSummary}
                </p>
              )}
            </div>
          </details>
        )}
      </header>

      {/* Interactive Curriculum & Tuition Calculator */}
      <CurriculumTuitionViewer curriculum={curriculum} />

      {/* Embedded KKHT Scholarship History Chart */}
      {kkhtBundle && <ProgramKkhtSection bundle={kkhtBundle} />}
    </div>
  );
}
