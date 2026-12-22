"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Clock,
  Filter,
  LayoutGrid,
  Search,
  Table2,
  X,
} from "lucide-react";
import {
  COMPLETENESS_META,
  formatAnnualTuitionRange,
  formatSemesterTuitionRange,
  formatVnd,
  normalizeVietnameseSearch,
  SCHOOL_LABELS,
  TIER_META,
} from "@/lib/formatters";
import { TuitionFormulaTooltip } from "@/components/tuition-formula-tooltip";
import type { ProgramSummary, ProgramTier, SchoolCode } from "@/types/hust";

interface ProgramExplorerProps {
  programs: ProgramSummary[];
  bySchoolCounts: Record<SchoolCode, number>;
  byTierCounts: Record<ProgramTier, number>;
}

type SortOption =
  | "code-asc"
  | "tuition-asc"
  | "tuition-desc"
  | "credits-desc";

const SCHOOL_ORDER: SchoolCode[] = [
  "soict",
  "seee",
  "sme",
  "scls",
  "sem",
  "smse",
  "sep",
  "fami",
  "sofl",
  "fed",
];

const TIER_ORDER: ProgramTier[] = [
  "standard",
  "elitech",
  "elitech_premium",
  "talent",
  "pfiev",
  "dual_degree",
  "international",
];

export function ProgramExplorer({
  programs,
  bySchoolCounts,
  byTierCounts,
}: ProgramExplorerProps) {
  const [query, setQuery] = useState("");
  const [selectedSchool, setSelectedSchool] = useState<SchoolCode | "all">("all");
  const [selectedTier, setSelectedTier] = useState<ProgramTier | "all">("all");
  const [onlyStem, setOnlyStem] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("code-asc");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");

  const stemCount = useMemo(
    () => programs.filter((p) => p.stemEligibility.eligible).length,
    [programs]
  );

  const deferredQuery = useDeferredValue(query);

  const filteredPrograms = useMemo(() => {
    const q = normalizeVietnameseSearch(deferredQuery);

    const list = programs.filter((p) => {
      if (selectedSchool !== "all" && p.schoolCode !== selectedSchool) {
        return false;
      }
      if (selectedTier !== "all" && p.programTier !== selectedTier) {
        return false;
      }
      if (onlyStem && !p.stemEligibility.eligible) {
        return false;
      }
      if (!q) return true;

      const haystack = normalizeVietnameseSearch(
        [
          p.programCode,
          ...p.aliases,
          p.moetMajorCode,
          p.nameVi,
          p.nameEn,
          p.schoolName,
          SCHOOL_LABELS[p.schoolCode]?.short ?? "",
        ].join(" ")
      );
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case "tuition-asc":
          return a.tuition.yearlyMinVnd - b.tuition.yearlyMinVnd;
        case "tuition-desc":
          return b.tuition.yearlyMaxVnd - a.tuition.yearlyMaxVnd;
        case "credits-desc":
          return b.totalCredits - a.totalCredits;
        default:
          return a.programCode.localeCompare(b.programCode, "vi");
      }
    });
  }, [programs, deferredQuery, selectedSchool, selectedTier, onlyStem, sortBy]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    selectedSchool !== "all" ||
    selectedTier !== "all" ||
    onlyStem;

  function resetFilters() {
    setQuery("");
    setSelectedSchool("all");
    setSelectedTier("all");
    setOnlyStem(false);
  }

  return (
    <section className="space-y-6" aria-label="Bộ lọc và danh mục ngành đào tạo">
      {/* Control Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            {/* Search Box */}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm mã ngành (IT1, EE1, IT-E10, FL2...) hoặc tên ngành, Trường/Khoa..."
                aria-label="Tìm kiếm mã ngành hoặc tên chương trình đào tạo"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2.5 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Secondary Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                <Filter className="h-3.5 w-3.5 text-slate-500" />
                <span className="sr-only">Sắp xếp theo</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="bg-transparent font-semibold text-slate-800 focus:outline-none"
                >
                  <option value="code-asc">Mã ngành A → Z</option>
                  <option value="tuition-asc">Học phí thấp → cao</option>
                  <option value="tuition-desc">Học phí cao → thấp</option>
                  <option value="credits-desc">Tín chỉ nhiều nhất</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => setOnlyStem((prev) => !prev)}
                aria-pressed={onlyStem}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  onlyStem
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Award className="h-3.5 w-3.5" />
                <span>Thuộc diện HB STEM ({stemCount})</span>
              </button>

              <div
                role="group"
                aria-label="Chế độ hiển thị danh sách ngành"
                className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-pressed={viewMode === "grid"}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "grid"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Thẻ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-pressed={viewMode === "table"}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    viewMode === "table"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Bảng</span>
                </button>
              </div>
            </div>
          </div>

          {/* School Filter Pills */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">
                Trường / Khoa giảng dạy:
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-semibold text-[#c8102e] hover:underline"
                >
                  Đặt lại bộ lọc
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedSchool("all")}
                aria-pressed={selectedSchool === "all"}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  selectedSchool === "all"
                    ? "border-[#c8102e] bg-[#c8102e] text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                Tất cả ({programs.length})
              </button>
              {SCHOOL_ORDER.map((schoolCode) => {
                const count = bySchoolCounts[schoolCode] ?? 0;
                const active = selectedSchool === schoolCode;
                return (
                  <button
                    key={schoolCode}
                    type="button"
                    onClick={() => setSelectedSchool(schoolCode)}
                    aria-pressed={active}
                    title={SCHOOL_LABELS[schoolCode].full}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-[#c8102e] bg-[#c8102e] font-semibold text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {SCHOOL_LABELS[schoolCode].short}{" "}
                    <span
                      className={active ? "text-rose-100" : "text-slate-400"}
                    >
                      ({count})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Program Tier Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
            <span className="mr-1 text-xs font-semibold text-slate-600">
              Hệ đào tạo:
            </span>
            <button
              type="button"
              onClick={() => setSelectedTier("all")}
              aria-pressed={selectedTier === "all"}
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                selectedTier === "all"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Tất cả
            </button>
            {TIER_ORDER.map((tier) => {
              const count = byTierCounts[tier] ?? 0;
              if (!count) return null;
              const active = selectedTier === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setSelectedTier(tier)}
                  aria-pressed={active}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-slate-900 bg-slate-900 font-semibold text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {TIER_META[tier].shortLabel} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-sm text-slate-600">
        <p>
          Đang hiển thị{" "}
          <span className="font-bold text-slate-900">
            {filteredPrograms.length}
          </span>{" "}
          / {programs.length} chương trình đào tạo
        </p>
      </div>

      {filteredPrograms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <p className="text-base font-semibold text-slate-800">
            Không tìm thấy ngành phù hợp với bộ lọc hiện tại
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Thử tìm theo mã tuyển sinh như IT1, EE2, ME1, CH-E20 hoặc xóa bớt bộ lọc.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-4 py-2 text-sm font-semibold text-white hover:bg-[#9e0b22]"
          >
            Xem toàn bộ {programs.length} ngành
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPrograms.map((program) => {
            const tierInfo = TIER_META[program.programTier];
            const schoolShort = SCHOOL_LABELS[program.schoolCode]?.short;
            const completeness =
              COMPLETENESS_META[program.curriculumCompleteness];
            const isDualRate =
              program.tuition.billingMode === "tchp" &&
              program.tuition.generalEdUnitPricePerTchp2026Vnd > 0 &&
              program.tuition.generalEdUnitPricePerTchp2026Vnd !==
                program.tuition.unitPricePerTchp2026Vnd;

            return (
              <article
                key={program.programCode}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-[#c8102e]/40 hover:shadow-md"
              >
                <div>
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-lg bg-[#c8102e] px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-white">
                        {program.programCode}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tierInfo.badgeClass}`}
                      >
                        {tierInfo.shortLabel}
                      </span>
                    </div>

                    {program.stemEligibility.eligible && (
                      <span
                        title="Ngành thuộc danh mục cho vay / Học bổng STEM của Chính phủ"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200"
                      >
                        <Award className="h-3 w-3" />
                        STEM
                      </span>
                    )}
                  </div>

                  {/* Title & School */}
                  <h2 className="mt-3 text-base font-bold leading-snug text-slate-900 group-hover:text-[#c8102e]">
                    <Link
                      href={`/nganh/${encodeURIComponent(program.programCode)}`}
                      className="focus:outline-none"
                    >
                      {program.nameVi}
                    </Link>
                  </h2>

                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>
                      {schoolShort} — {program.schoolName}
                    </span>
                  </p>

                  {/* Tuition Box */}
                  <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/90 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Học phí 2026–2027
                      </span>
                      <TuitionFormulaTooltip
                        align="right"
                        payload={{
                          kind: "program",
                          programCode: program.programCode,
                          programName: program.nameVi,
                          tuition: program.tuition,
                        }}
                      >
                        <span className="tabular-nums text-sm font-bold text-[#c8102e] underline decoration-rose-200 decoration-dotted underline-offset-4">
                          {formatAnnualTuitionRange(
                            program.tuition.yearlyMinVnd,
                            program.tuition.yearlyMaxVnd
                          )}
                        </span>
                      </TuitionFormulaTooltip>
                    </div>

                    {program.tuition.computed?.avgYearVnd > 0 && (
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>TB theo khung CTĐT:</span>
                        <span className="font-mono font-semibold text-slate-700">
                          ~{formatVnd(program.tuition.computed.avgYearVnd)}/năm
                        </span>
                      </div>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
                      <span>
                        {program.tuition.billingMode === "semester_flat" ? (
                          <span className="font-semibold text-slate-800">
                            Trọn gói{" "}
                            {formatSemesterTuitionRange(
                              program.tuition.semesterMinVnd,
                              program.tuition.semesterMaxVnd
                            )}
                          </span>
                        ) : (
                          <>
                            Đơn giá:{" "}
                            <strong className="tabular-nums text-slate-800">
                              {formatVnd(program.tuition.unitPricePerTchp2026Vnd)}
                            </strong>
                            /TCHP
                          </>
                        )}
                      </span>

                      {isDualRate && (
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                          ĐC:{" "}
                          {formatVnd(
                            program.tuition.generalEdUnitPricePerTchp2026Vnd
                          )}
                        </span>
                      )}
                      {program.tuition.partnerFeePerYearVnd > 0 && (
                        <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-medium text-purple-700 ring-1 ring-purple-200">
                          +Phí ĐT{" "}
                          {formatVnd(program.tuition.partnerFeePerYearVnd)}/năm
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Metadata & CTA */}
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                      <strong className="text-slate-800">
                        {program.totalCredits}
                      </strong>{" "}
                      TC
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {program.durationYears} năm
                    </span>
                    <span
                      className={`ml-auto rounded border px-1.5 py-0.5 text-[10px] font-medium ${completeness.badgeClass}`}
                    >
                      {program.curriculumCourseCount} HP
                    </span>
                  </div>

                  <Link
                    href={`/nganh/${encodeURIComponent(program.programCode)}`}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#c8102e]"
                  >
                    <span>Xem CTĐT & Tính học phí</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* Responsive Table View */
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div
            tabIndex={0}
            role="region"
            aria-label="Bảng so sánh nhanh 77 chương trình đào tạo HUST"
            className="hust-table-wrapper max-h-[75vh] rounded-2xl"
          >
            <table className="hust-table hust-table-responsive text-left text-sm">
              <thead className="bg-slate-100/95 text-xs font-semibold uppercase tracking-wide text-slate-600 backdrop-blur">
                <tr>
                  <th className="border-b border-slate-200 px-4 py-3">
                    Mã ngành
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3">
                    Tên chương trình & Đơn vị
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3">
                    Hệ đào tạo
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3 text-right">
                    Tín chỉ
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3 text-right">
                    Đơn giá/TCHP
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3 text-right">
                    Dự kiến/năm
                  </th>
                  <th className="border-b border-slate-200 px-4 py-3 text-right">
                    Chi tiết
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPrograms.map((program) => {
                  const tierInfo = TIER_META[program.programTier];
                  return (
                    <tr
                      key={program.programCode}
                      className="transition-colors hover:bg-rose-50/30"
                    >
                      <td
                        data-label="Mã ngành"
                        className="px-4 py-3 font-mono text-xs font-bold text-[#c8102e]"
                      >
                        <div className="flex items-center gap-1.5">
                          <span>{program.programCode}</span>
                          {program.stemEligibility.eligible && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-emerald-700">
                              STEM
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        data-label="Tên chương trình & Đơn vị"
                        className="px-4 py-3"
                      >
                        <Link
                          href={`/nganh/${encodeURIComponent(program.programCode)}`}
                          className="font-semibold text-slate-900 hover:text-[#c8102e]"
                        >
                          {program.nameVi}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {SCHOOL_LABELS[program.schoolCode]?.short} —{" "}
                          {program.schoolName} ({program.curriculumCourseCount} HP)
                        </div>
                      </td>
                      <td data-label="Hệ đào tạo" className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${tierInfo.badgeClass}`}
                        >
                          {tierInfo.shortLabel}
                        </span>
                      </td>
                      <td
                        data-label="Tín chỉ tốt nghiệp"
                        className="px-4 py-3 text-right tabular-nums text-slate-700"
                      >
                        {program.totalCredits} TC ({program.durationYears} năm)
                      </td>
                      <td
                        data-label="Đơn giá 2026–2027"
                        className="px-4 py-3 text-right tabular-nums font-medium text-slate-800"
                      >
                        <TuitionFormulaTooltip
                          align="right"
                          payload={{
                            kind: "program",
                            programCode: program.programCode,
                            programName: program.nameVi,
                            tuition: program.tuition,
                          }}
                        >
                          <span>
                            {program.tuition.billingMode === "semester_flat"
                              ? "Theo kỳ"
                              : formatVnd(program.tuition.unitPricePerTchp2026Vnd)}
                          </span>
                        </TuitionFormulaTooltip>
                      </td>
                      <td
                        data-label="Học phí dự kiến/năm"
                        className="px-4 py-3 text-right tabular-nums font-bold text-[#c8102e]"
                      >
                        <TuitionFormulaTooltip
                          align="right"
                          payload={{
                            kind: "program",
                            programCode: program.programCode,
                            programName: program.nameVi,
                            tuition: program.tuition,
                          }}
                        >
                          <span className="underline decoration-rose-200 decoration-dotted underline-offset-4">
                            {formatAnnualTuitionRange(
                              program.tuition.yearlyMinVnd,
                              program.tuition.yearlyMaxVnd
                            )}
                          </span>
                        </TuitionFormulaTooltip>
                      </td>
                      <td data-label="Hành động" className="px-4 py-3 text-right">
                        <Link
                          href={`/nganh/${encodeURIComponent(program.programCode)}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c8102e]"
                        >
                          <span>Mở CTĐT</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
