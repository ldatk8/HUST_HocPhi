"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Award,
  BarChart2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Info,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { KkhtTrendChart, TIER_CHART_STYLE } from "@/components/kkht-trend-chart";
import {
  buildCrossMajorComparison,
  buildMajorStudySemesterSeries,
  evaluateKkhtEligibility,
  KKHT_GPA_BUCKET_LABELS,
  KKHT_TIER_ORDER,
  parseTermMeta,
  sortTermsChronologically,
} from "@/lib/calculators/scholarship";
import {
  formatVnd,
  normalizeVietnameseSearch,
  SCHOOL_LABELS,
  TIER_META,
} from "@/lib/formatters";
import type {
  KkhtExplorerDataset,
  ScholarshipTier,
  SchoolCode,
} from "@/types/hust";

interface KkhtExplorerProps {
  dataset: KkhtExplorerDataset;
}

const SCHOOL_CODES = Object.keys(SCHOOL_LABELS) as SchoolCode[];
const DEFAULT_PROGRAM = "IT1";

export function KkhtExplorer({ dataset }: KkhtExplorerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Derive URL-driven filter state safely
  const rawSchool = searchParams.get("school") ?? "all";
  const schoolFilter: "all" | SchoolCode =
    rawSchool !== "all" && rawSchool in SCHOOL_LABELS
      ? (rawSchool as SchoolCode)
      : "all";

  const filteredPrograms = useMemo(() => {
    if (schoolFilter === "all") return dataset.programs;
    return dataset.programs.filter((p) => p.schoolCode === schoolFilter);
  }, [dataset.programs, schoolFilter]);

  const rawProgram = (searchParams.get("program") ?? "").trim().toUpperCase();
  const selectedProgram = useMemo(() => {
    const byUrl = filteredPrograms.find(
      (p) => p.programCode.toUpperCase() === rawProgram
    );
    if (byUrl) return byUrl;
    const defaultMatch = filteredPrograms.find(
      (p) => p.programCode.toUpperCase() === DEFAULT_PROGRAM
    );
    return defaultMatch ?? filteredPrograms[0] ?? dataset.programs[0];
  }, [filteredPrograms, rawProgram, dataset.programs]);

  const rawKy = Number(searchParams.get("ky") ?? "1");
  const requestedStudySem =
    Number.isInteger(rawKy) && rawKy >= 1 && rawKy <= 12 ? rawKy : 1;

  const rawTierParam = searchParams.get("tier") ?? "A";
  const activeCompareTier: ScholarshipTier =
    rawTierParam === "B" ? "B" : rawTierParam === "C" ? "C" : "A";

  const [programSearch, setProgramSearch] = useState("");
  const [visibleTiers, setVisibleTiers] = useState<ScholarshipTier[]>([
    "A",
    "B",
    "C",
  ]);
  const [detailTerm, setDetailTerm] = useState<string>("2026.1");
  const [compareTerm, setCompareTerm] = useState<string>("2025.2");
  const [compareSort, setCompareSort] = useState<
    "cutoffGpa" | "medianGpa" | "awards"
  >("cutoffGpa");
  const [simGpa, setSimGpa] = useState("3.75");
  const [simDrl, setSimDrl] = useState("92");

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v || v === "all") {
        next.delete(k);
      } else {
        next.set(k, v);
      }
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const searchedPrograms = useMemo(() => {
    const q = normalizeVietnameseSearch(programSearch);
    if (!q) return filteredPrograms;
    return filteredPrograms.filter((p) =>
      normalizeVietnameseSearch(
        `${p.programCode} ${p.majorDisplayName} ${SCHOOL_LABELS[p.schoolCode]?.short ?? ""}`
      ).includes(q)
    );
  }, [filteredPrograms, programSearch]);

  const rawStudySeries = useMemo(
    () =>
      buildMajorStudySemesterSeries(dataset, {
        programCode: selectedProgram?.programCode ?? "",
        studySemester: requestedStudySem,
      }),
    [dataset, selectedProgram, requestedStudySem]
  );

  const activeStudySem = useMemo(() => {
    if (rawStudySeries.availableStudySemesters.includes(requestedStudySem)) {
      return requestedStudySem;
    }
    return rawStudySeries.availableStudySemesters[0] ?? 1;
  }, [rawStudySeries.availableStudySemesters, requestedStudySem]);

  const studySeries = useMemo(() => {
    if (activeStudySem === requestedStudySem) return rawStudySeries;
    return buildMajorStudySemesterSeries(dataset, {
      programCode: selectedProgram?.programCode ?? "",
      studySemester: activeStudySem,
    });
  }, [
    activeStudySem,
    requestedStudySem,
    rawStudySeries,
    dataset,
    selectedProgram,
  ]);

  const allTermsChrono = useMemo(
    () => sortTermsChronologically(dataset.overview.terms.map((t) => t.term)),
    [dataset.overview.terms]
  );

  const allTermsDesc = useMemo(
    () => [...allTermsChrono].reverse(),
    [allTermsChrono]
  );

  const activeDetailTerm = useMemo(() => {
    if (selectedProgram?.terms.includes(detailTerm)) return detailTerm;
    const progDesc = [...(selectedProgram?.terms ?? [])].reverse();
    return progDesc[0] ?? allTermsDesc[0];
  }, [detailTerm, selectedProgram, allTermsDesc]);

  const detailAllStats = useMemo(() => {
    if (!selectedProgram) return null;
    return (
      dataset.byMajorAllCohorts.find(
        (g) =>
          g.term === activeDetailTerm &&
          g.programCode.toUpperCase() ===
            selectedProgram.programCode.toUpperCase()
      ) ?? null
    );
  }, [dataset.byMajorAllCohorts, activeDetailTerm, selectedProgram]);

  const detailCohortStats = useMemo(() => {
    if (!selectedProgram) return [];
    return dataset.byMajorAndCohort
      .filter(
        (g) =>
          g.term === activeDetailTerm &&
          g.programCode.toUpperCase() ===
            selectedProgram.programCode.toUpperCase()
      )
      .sort((a, b) =>
        (a.cohort ?? "").localeCompare(b.cohort ?? "", "en", { numeric: true })
      );
  }, [dataset.byMajorAndCohort, activeDetailTerm, selectedProgram]);

  const detailCutoffs2020 = useMemo(() => {
    if (!selectedProgram) return [];
    return dataset.cutoffs2020
      .filter(
        (r) =>
          r.term === activeDetailTerm &&
          r.programCode.toUpperCase() ===
            selectedProgram.programCode.toUpperCase()
      )
      .sort(
        (a, b) =>
          a.cohort.localeCompare(b.cohort, "en", { numeric: true }) ||
          KKHT_TIER_ORDER.indexOf(a.tier) - KKHT_TIER_ORDER.indexOf(b.tier)
      );
  }, [dataset.cutoffs2020, activeDetailTerm, selectedProgram]);

  const comparisonRows = useMemo(
    () =>
      buildCrossMajorComparison(dataset, {
        term: compareTerm,
        tier: activeCompareTier,
        schoolCode: schoolFilter,
        sortBy: compareSort,
      }),
    [dataset, compareTerm, activeCompareTier, schoolFilter, compareSort]
  );

  const visibleComparisonRows = comparisonRows.slice(0, 20);
  const maxCompareAwards = useMemo(
    () => Math.max(1, ...visibleComparisonRows.map((r) => r.tierCount)),
    [visibleComparisonRows]
  );

  const latestInStudySem = useMemo(() => {
    const rec = studySeries.points.filter(
      (p) => p.dataKind === "recipient_stats"
    );
    return rec[rec.length - 1] ?? studySeries.points[studySeries.points.length - 1] ?? null;
  }, [studySeries.points]);

  const point20252InStudySem = useMemo(
    () => studySeries.points.find((p) => p.term === "2025.2") ?? null,
    [studySeries.points]
  );

  const eligibility = useMemo(() => {
    const gpa = Number(simGpa.replace(",", "."));
    const drl = Number(simDrl);
    return evaluateKkhtEligibility({ gpa, drl }, studySeries.points);
  }, [simGpa, simDrl, studySeries.points]);

  const toggleVisibleTier = (tier: ScholarshipTier) => {
    setVisibleTiers((prev) => {
      if (prev.includes(tier)) {
        return prev.length > 1 ? prev.filter((t) => t !== tier) : prev;
      }
      return KKHT_TIER_ORDER.filter((t) => prev.includes(t) || t === tier);
    });
  };

  const handleSelectProgram = (programCode: string, scrollToTop = false) => {
    updateParams({ program: programCode });
    if (scrollToTop && typeof window !== "undefined") {
      document
        .getElementById("kkht-main-chart")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const totalGpaDist = detailAllStats
    ? Math.max(1, ...detailAllStats.gpaCounts)
    : 1;

  return (
    <div className="space-y-8">
      {/* Filter Controls Card */}
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        {/* School pills */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              1. Chọn Trường / Khoa
            </span>
            {schoolFilter !== "all" && (
              <button
                type="button"
                onClick={() => updateParams({ school: null })}
                className="text-xs font-semibold text-[#c8102e] hover:underline"
              >
                Xem tất cả trường
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => updateParams({ school: null })}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                schoolFilter === "all"
                  ? "border-[#c8102e] bg-[#c8102e] text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
              }`}
            >
              Tất cả 10 Trường/Khoa ({dataset.programs.length})
            </button>
            {SCHOOL_CODES.map((sc) => {
              const cnt = dataset.programs.filter(
                (p) => p.schoolCode === sc
              ).length;
              const active = schoolFilter === sc;
              return (
                <button
                  key={sc}
                  type="button"
                  onClick={() => updateParams({ school: sc, program: null })}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-[#c8102e] bg-[#c8102e] text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-[#9e0b22]"
                  }`}
                >
                  {SCHOOL_LABELS[sc].short}{" "}
                  <span className={active ? "text-rose-100" : "text-slate-400"}>
                    ({cnt})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Major Picker + Quick Study Semester Selector */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-12">
          <div className="space-y-1.5 md:col-span-6">
            <label
              htmlFor="kkht-program-search"
              className="block text-xs font-bold uppercase tracking-wide text-slate-500"
            >
              2. Chọn Ngành / Chương trình
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                id="kkht-program-search"
                type="text"
                value={programSearch}
                onChange={(e) => setProgramSearch(e.target.value)}
                placeholder="Tìm mã hoặc tên ngành (VD: IT1, EE2, Việt Nhật...)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>
            <select
              aria-label="Chọn ngành để xem biểu đồ KKHT"
              value={selectedProgram?.programCode ?? ""}
              onChange={(e) => handleSelectProgram(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#c8102e] focus:outline-none sm:text-sm"
            >
              {searchedPrograms.map((p) => (
                <option key={p.programCode} value={p.programCode}>
                  {p.programCode} — {p.majorDisplayName} (
                  {SCHOOL_LABELS[p.schoolCode]?.short})
                </option>
              ))}
              {searchedPrograms.length === 0 && (
                <option value={selectedProgram?.programCode ?? ""}>
                  Không tìm thấy — đang giữ {selectedProgram?.programCode}
                </option>
              )}
            </select>
          </div>

          <div className="space-y-1.5 md:col-span-6">
            <span className="block text-xs font-bold uppercase tracking-wide text-slate-500">
              3. Chọn Kỳ học (Kỳ 1 → Kỳ 9)
            </span>
            <p className="text-xs text-slate-500">
              Mỗi biểu đồ so sánh điểm chuẩn của{" "}
              <strong className="text-slate-700">đúng kỳ học đó</strong> giữa
              các khóa qua các học kỳ chính thức (VD: 2020.2, 2023.2, 2025.2).
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {rawStudySeries.availableStudySemesters.map((sem) => {
                const active = sem === activeStudySem;
                return (
                  <button
                    key={sem}
                    type="button"
                    onClick={() => updateParams({ ky: String(sem) })}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                      active
                        ? "border-[#c8102e] bg-[#c8102e] text-white shadow-xs"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-[#9e0b22]"
                    }`}
                  >
                    Kỳ {sem}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section 1: Main Trend Chart + Quick KPIs */}
      {selectedProgram && (
        <section id="kkht-main-chart" className="scroll-mt-20 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-lg bg-[#c8102e] px-2 py-0.5 font-mono text-xs font-bold text-white">
                  {selectedProgram.programCode}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${TIER_META[selectedProgram.programTier]?.badgeClass ?? "border-slate-200 bg-slate-100 text-slate-700"}`}
                >
                  {TIER_META[selectedProgram.programTier]?.shortLabel ??
                    selectedProgram.programTier}
                </span>
              </div>
              <p className="mt-2 line-clamp-2 text-sm font-bold text-slate-900">
                {selectedProgram.majorDisplayName}
              </p>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span>{SCHOOL_LABELS[selectedProgram.schoolCode]?.short}</span>
                {selectedProgram.inProgramsMaster && (
                  <Link
                    href={`/nganh/${selectedProgram.programCode}`}
                    className="inline-flex items-center gap-1 font-semibold text-[#c8102e] hover:underline"
                  >
                    <span>Xem CTĐT</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <p className="text-xs font-semibold text-amber-800">
                Chuẩn Kỳ {activeStudySem} gần nhất (
                {latestInStudySem?.term ?? "—"}
                {latestInStudySem?.cohort ? ` · ${latestInStudySem.cohort}` : ""})
              </p>
              {latestInStudySem ? (
                <div className="mt-2 flex items-baseline gap-3 font-mono text-sm font-bold tabular-nums">
                  <span className="text-amber-800">
                    A: {latestInStudySem.tiers.A?.cutoffGpa.toFixed(2) ?? "—"}
                  </span>
                  <span className="text-sky-800">
                    B: {latestInStudySem.tiers.B?.cutoffGpa.toFixed(2) ?? "—"}
                  </span>
                  <span className="text-emerald-800">
                    C: {latestInStudySem.tiers.C?.cutoffGpa.toFixed(2) ?? "—"}
                  </span>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-600">Chưa có dữ liệu</p>
              )}
              <p className="mt-1 text-[11px] text-amber-900/75">
                Min GPA của khóa học Kỳ {activeStudySem}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-semibold text-slate-500">
                Tổng suất cấp HB đã ghi nhận
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {selectedProgram.totalAwardsAllTerms.toLocaleString("vi-VN")}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Qua {selectedProgram.terms.length} kỳ ({selectedProgram.cohorts.length}{" "}
                khóa)
              </p>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
              <p className="text-xs font-semibold text-[#9e0b22]">
                Tiền HB Loại A TB — Kỳ {activeStudySem} (2025.2)
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900">
                {point20252InStudySem?.tiers.A?.avgAmountVnd
                  ? formatVnd(point20252InStudySem.tiers.A.avgAmountVnd)
                  : "—"}
              </p>
              <p className="mt-1 text-[11px] text-slate-600">
                {point20252InStudySem?.tiers.A?.minAmountVnd &&
                point20252InStudySem?.tiers.A?.maxAmountVnd
                  ? `${formatVnd(point20252InStudySem.tiers.A.minAmountVnd)} – ${formatVnd(point20252InStudySem.tiers.A.maxAmountVnd)}`
                  : "Không có mẫu Loại A ở kỳ 2025.2"}
              </p>
            </div>
          </div>

          <KkhtTrendChart
            points={studySeries.points}
            availableStudySemesters={studySeries.availableStudySemesters}
            selectedStudySemester={activeStudySem}
            onSelectStudySemester={(sem) => updateParams({ ky: String(sem) })}
            visibleTiers={visibleTiers}
            onToggleTier={toggleVisibleTier}
            selectedTerm={activeDetailTerm}
            onSelectTerm={(term) => setDetailTerm(term)}
            title={`Điểm chuẩn Kỳ ${activeStudySem} — ${selectedProgram.programCode} (${selectedProgram.majorDisplayName})`}
            subtitle={`Trục ngang: Học kỳ cấp HB (${studySeries.points.map((p) => p.term).join(", ") || "—"}) · Trục dọc: GPA (A/B/C)`}
          />
        </section>
      )}

      {/* Section 2: Eligibility Simulator for Selected Study Semester */}
      {selectedProgram && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#c8102e]">
              <Calculator className="h-4 w-4" />
              <span>Mô phỏng nhanh cho Kỳ {activeStudySem}</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Ước tính cơ hội Học bổng KKHT — {selectedProgram.programCode} (Kỳ{" "}
              {activeStudySem})
            </h2>
            <p className="text-xs text-slate-500">
              Nhập GPA và ĐRL của bạn ở Kỳ {activeStudySem} để đối chiếu trực
              tiếp với điểm chuẩn các khóa trước cũng học Kỳ {activeStudySem}.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="grid grid-cols-2 gap-3 md:col-span-5">
              <label className="space-y-1">
                <span className="text-xs font-bold text-slate-700">
                  GPA học kỳ (0.00–4.00)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="4"
                  value={simGpa}
                  onChange={(e) => setSimGpa(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold text-slate-900 focus:border-[#c8102e] focus:bg-white focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-bold text-slate-700">
                  ĐRL (0–100)
                </span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={simDrl}
                  onChange={(e) => setSimDrl(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-bold text-slate-900 focus:border-[#c8102e] focus:bg-white focus:outline-none"
                />
              </label>
            </div>

            <div className="md:col-span-7">
              {!eligibility.valid ? (
                <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{eligibility.error}</span>
                </div>
              ) : !eligibility.ruleEligibleTier ? (
                <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                  <XCircle className="h-4 w-4 shrink-0 text-slate-400" />
                  <span>
                    Chưa đạt điều kiện sàn KKHT (tối thiểu Loại C: GPA ≥ 2.50 và
                    ĐRL ≥ 65).
                  </span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700">
                    Mức đủ điều kiện sàn theo quy chế:{" "}
                    <span
                      className={`rounded-md border px-2 py-0.5 font-bold ${TIER_CHART_STYLE[eligibility.ruleEligibleTier].softBg} ${TIER_CHART_STYLE[eligibility.ruleEligibleTier].border} ${TIER_CHART_STYLE[eligibility.ruleEligibleTier].text}`}
                    >
                      {TIER_CHART_STYLE[eligibility.ruleEligibleTier].label}
                    </span>
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {eligibility.evaluations.map((ev) => {
                      const pt = studySeries.points.find(
                        (p) => p.term === ev.term
                      );
                      return (
                        <div
                          key={ev.term}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-slate-800">
                              {ev.term}
                              {pt?.cohort ? ` · ${pt.cohort}` : ""}
                            </span>
                            {ev.status === "safe" && (
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Khá chắc
                              </span>
                            )}
                            {ev.status === "competitive" && (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Cạnh tranh
                              </span>
                            )}
                            {ev.status === "below_cutoff" && (
                              <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                                <XCircle className="h-3.5 w-3.5" />
                                Dưới chuẩn
                              </span>
                            )}
                            {ev.status === "no_tier_data" && (
                              <span className="text-slate-400">Không có mẫu</span>
                            )}
                          </div>
                          {ev.cutoffGpa !== undefined && (
                            <p className="mt-1 font-mono text-[11px] text-slate-600">
                              Chuẩn: {ev.cutoffGpa.toFixed(2)} · Chênh:{" "}
                              <strong
                                className={
                                  (ev.gpaDeltaFromCutoff ?? 0) >= 0
                                    ? "text-emerald-700"
                                    : "text-rose-700"
                                }
                              >
                                {(ev.gpaDeltaFromCutoff ?? 0) >= 0 ? "+" : ""}
                                {(ev.gpaDeltaFromCutoff ?? 0).toFixed(2)}
                              </strong>
                            </p>
                          )}
                          {ev.fallbackTier && (
                            <p className="mt-0.5 text-[10px] text-sky-700">
                              Có thể xét xuống Loại {ev.fallbackTier}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Section 3: Per-Term Cohort Breakdown & GPA Distribution */}
      {selectedProgram && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Chi tiết theo Khóa &amp; Phân bố GPA của 1 Kỳ cấp HB
              </h2>
              <p className="text-xs text-slate-500 sm:text-sm">
                Chọn học kỳ cấp học bổng để xem phân phối điểm GPA và bảng điểm
                chuẩn chi tiết từng khóa ngành {selectedProgram.programCode}.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedProgram.terms
                .slice()
                .reverse()
                .map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setDetailTerm(term)}
                    className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold transition-colors ${
                      activeDetailTerm === term
                        ? "border-[#c8102e] bg-[#c8102e] text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-200 hover:text-[#c8102e]"
                    }`}
                  >
                    {term}
                  </button>
                ))}
            </div>
          </div>

          {detailAllStats ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-800">
                    Phân bố GPA kỳ {activeDetailTerm}
                  </h3>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {detailAllStats.totalAwards} suất
                  </span>
                </div>
                <div className="mt-4 space-y-2.5">
                  {KKHT_GPA_BUCKET_LABELS.map((bucket, idx) => {
                    const count = detailAllStats.gpaCounts[idx] ?? 0;
                    const pct = Math.round((count / totalGpaDist) * 100);
                    return (
                      <div key={bucket} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-mono font-semibold text-slate-700">
                            {bucket}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {count} SV
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-[#c8102e] transition-all"
                            style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 sm:block">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left font-bold text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Khóa</th>
                        <th className="px-3 py-2.5 text-amber-800">
                          Loại A (Min / Med / Max)
                        </th>
                        <th className="px-3 py-2.5 text-sky-800">
                          Loại B (Min / Med)
                        </th>
                        <th className="px-3 py-2.5 text-emerald-800">
                          Loại C (Min)
                        </th>
                        <th className="px-3 py-2.5 text-right">Suất</th>
                        {activeDetailTerm === "2025.2" && (
                          <th className="px-3 py-2.5 text-right">
                            Tiền TB (A)
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {detailCohortStats.map((row) => (
                        <tr key={row.cohort} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                            {row.cohort}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700">
                            {row.tiers.A
                              ? `${row.tiers.A.minGpa.toFixed(2)} / ${row.tiers.A.medianGpa.toFixed(2)} / ${row.tiers.A.maxGpa.toFixed(2)} (${row.tiers.A.count})`
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700">
                            {row.tiers.B
                              ? `${row.tiers.B.minGpa.toFixed(2)} / ${row.tiers.B.medianGpa.toFixed(2)} (${row.tiers.B.count})`
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700">
                            {row.tiers.C
                              ? `${row.tiers.C.minGpa.toFixed(2)} (${row.tiers.C.count})`
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                            {row.totalAwards}
                          </td>
                          {activeDetailTerm === "2025.2" && (
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#9e0b22]">
                              {row.tiers.A?.avgAmountVnd
                                ? formatVnd(row.tiers.A.avgAmountVnd)
                                : "—"}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-2.5 sm:hidden">
                  {detailCohortStats.map((row) => (
                    <div
                      key={row.cohort}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span className="font-mono">{row.cohort}</span>
                        <span>{row.totalAwards} suất</span>
                      </div>
                      <div className="mt-2 space-y-1 font-mono tabular-nums">
                        {KKHT_TIER_ORDER.map((t) => {
                          const ts = row.tiers[t];
                          if (!ts) return null;
                          return (
                            <div
                              key={t}
                              className="flex items-center justify-between"
                            >
                              <span className={TIER_CHART_STYLE[t].text}>
                                Loại {t} ({ts.count}):
                              </span>
                              <span>
                                Min {ts.minGpa.toFixed(2)} · Med{" "}
                                {ts.medianGpa.toFixed(2)}
                              </span>
                            </div>
                          );
                        })}
                        {row.tiers.A?.avgAmountVnd && (
                          <div className="border-t border-slate-200 pt-1 text-right text-[11px] font-semibold text-[#9e0b22]">
                            Tiền TB (A): {formatVnd(row.tiers.A.avgAmountVnd)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-bold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Khóa</th>
                    <th className="px-3 py-2.5">Nhóm ngành gốc</th>
                    <th className="px-3 py-2.5">Mức HB</th>
                    <th className="px-3 py-2.5">Điều kiện sàn</th>
                    <th className="px-3 py-2.5 text-right">Điểm chuẩn GPA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {detailCutoffs2020.map((r, i) => (
                    <tr
                      key={`${r.cohort}-${r.tier}-${r.majorDisplayName}-${i}`}
                    >
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                        {r.cohort}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {r.majorDisplayName}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 font-semibold ${TIER_CHART_STYLE[r.tier].softBg} ${TIER_CHART_STYLE[r.tier].border} ${TIER_CHART_STYLE[r.tier].text}`}
                        >
                          Loại {r.tier}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-600">
                        GPA ≥{r.minGpaRule.toFixed(1)} · ĐRL ≥{r.minDrlRule}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-[#c8102e]">
                        {r.cutoffScore.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Section 4: Cross-Major Comparison Chart */}
      <section className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#c8102e]">
              <BarChart2 className="h-4 w-4" />
              <span>Xếp hạng liên ngành</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              So sánh điểm chuẩn giữa các ngành kỳ {compareTerm}
              {schoolFilter !== "all"
                ? ` (${SCHOOL_LABELS[schoolFilter].short})`
                : ""}
            </h2>
            <p className="text-xs text-slate-500">
              Nhấn vào một ngành bất kỳ để xem biểu đồ xu hướng Kỳ{" "}
              {activeStudySem} của ngành đó.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Chọn kỳ học so sánh"
              value={compareTerm}
              onChange={(e) => setCompareTerm(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#c8102e] focus:outline-none"
            >
              {allTermsDesc.map((t) => (
                <option key={t} value={t}>
                  {parseTermMeta(t).shortLabel} ({t})
                </option>
              ))}
            </select>

            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {KKHT_TIER_ORDER.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => updateParams({ tier: t })}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                    activeCompareTier === t
                      ? "bg-[#c8102e] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Loại {t}
                </button>
              ))}
            </div>

            <select
              aria-label="Sắp xếp theo"
              value={compareSort}
              onChange={(e) =>
                setCompareSort(
                  e.target.value as "cutoffGpa" | "medianGpa" | "awards"
                )
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#c8102e] focus:outline-none"
            >
              <option value="cutoffGpa">Sắp xếp: Min GPA cao nhất</option>
              <option value="medianGpa">Sắp xếp: Trung vị cao nhất</option>
              <option value="awards">Sắp xếp: Nhiều suất nhất</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          {visibleComparisonRows.map((row) => {
            const isSelected =
              selectedProgram?.programCode.toUpperCase() ===
              row.programCode.toUpperCase();
            const widthPct =
              compareSort === "awards"
                ? Math.max(6, Math.round((row.tierCount / maxCompareAwards) * 100))
                : Math.max(
                    8,
                    Math.round(
                      (((compareSort === "medianGpa"
                        ? row.medianGpa
                        : row.cutoffGpa) -
                        2.4) /
                        1.6) *
                        100
                    )
                  );
            const metricVal =
              compareSort === "awards"
                ? `${row.tierCount}`
                : (compareSort === "medianGpa"
                    ? row.medianGpa
                    : row.cutoffGpa
                  ).toFixed(2);
            return (
              <button
                key={row.programCode}
                type="button"
                onClick={() => handleSelectProgram(row.programCode, true)}
                className={`group flex w-full flex-col gap-1 rounded-xl border px-3 py-2 text-left transition-colors sm:flex-row sm:items-center sm:gap-3 ${
                  isSelected
                    ? "border-[#c8102e] bg-rose-50/70"
                    : "border-slate-100 bg-slate-50/60 hover:border-rose-200 hover:bg-rose-50/40"
                }`}
              >
                <div className="flex items-center gap-2 sm:w-64 sm:shrink-0">
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white group-hover:bg-[#c8102e]">
                    {row.programCode}
                  </span>
                  <span className="truncate text-xs font-semibold text-slate-800">
                    {row.majorDisplayName}
                  </span>
                </div>
                <div className="flex flex-1 items-center gap-2.5">
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, widthPct)}%`,
                        backgroundColor: TIER_CHART_STYLE[activeCompareTier].color,
                      }}
                    />
                  </div>
                  <span className="w-16 shrink-0 text-right font-mono text-xs font-bold tabular-nums text-slate-900">
                    {metricVal}
                    {compareSort === "awards" ? " SV" : ""}
                  </span>
                </div>
              </button>
            );
          })}
          {visibleComparisonRows.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">
              Không có dữ liệu xếp hạng cho bộ lọc hiện tại.
            </p>
          )}
        </div>
      </section>

      {/* Section 5: Rules & Data Transparency */}
      <details className="group rounded-3xl border border-slate-200 bg-white shadow-xs">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-sm font-bold text-slate-800 hover:text-[#c8102e]">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              Quy chế xét học bổng KKHT (Quỹ 8%) &amp; Minh bạch nguồn dữ liệu
            </span>
          </span>
          <ChevronDown className="h-4 w-4 -rotate-90 transition-transform group-open:rotate-0" />
        </summary>
        <div className="space-y-4 border-t border-slate-100 px-5 py-4 text-xs leading-relaxed text-slate-600 sm:text-sm">
          <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 font-medium text-emerald-900">
            <Info className="mr-1.5 inline h-4 w-4" />
            {dataset.overview.privacyNotice}
          </p>

          {dataset.overview.kkhtRules.fundAllocation && (
            <p>
              <strong className="text-slate-800">Phân bổ quỹ: </strong>
              {dataset.overview.kkhtRules.fundAllocation}
            </p>
          )}
          {dataset.overview.kkhtRules.selectionOrder && (
            <p>
              <strong className="text-slate-800">Thứ tự xét duyệt: </strong>
              {dataset.overview.kkhtRules.selectionOrder}
            </p>
          )}
          {dataset.overview.kkhtRules.baseAmountFormula && (
            <p>
              <strong className="text-slate-800">Công thức mức cấp: </strong>
              {dataset.overview.kkhtRules.baseAmountFormula}
            </p>
          )}

          <div>
            <h3 className="mb-2 font-bold text-slate-800">
              Các kỳ hiện chưa có tệp công khai để tổng hợp (
              {dataset.overview.unavailableTerms.length} kỳ)
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {dataset.overview.unavailableTerms.map((u) => (
                <div
                  key={u.term}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between font-mono font-bold text-slate-800">
                    <span>{u.term}</span>
                    {u.reportedTotal && (
                      <span className="text-slate-500">
                        ~{u.reportedTotal} suất
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {u.reason}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Award className="h-4 w-4 text-amber-500" />
            <span>
              Các mức chuẩn Loại A/B/C chỉ phản ánh ngưỡng sàn và thống kê ẩn
              danh quá khứ; điểm chuẩn từng kỳ thay đổi theo phổ điểm thực tế và
              quỹ học bổng của từng Ngành–Khóa.
            </span>
          </div>
        </div>
      </details>
    </div>
  );
}
