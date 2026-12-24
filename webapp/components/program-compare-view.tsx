"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  GitCompareArrows,
  KanbanSquare,
  Layers,
  ListChecks,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  alignCurriculaByKnowledgeGroup,
  alignCurriculaBySemester,
  computeCourseOverlap,
  type CompareCourseFilter,
  type CompareMode,
  type CompareRow,
} from "@/lib/calculators/compare";
import { CourseDetailModal, type CourseModalBasicInfo } from "@/components/course-detail-modal";
import { getCourseKey } from "@/lib/calculators/tuition";
import {
  formatAnnualTuitionRange,
  formatSemesterTuitionRange,
  formatVnd,
  normalizeVietnameseSearch,
  SCHOOL_LABELS,
  TIER_META,
} from "@/lib/formatters";
import type {
  CurriculumCourse,
  ProgramCurriculum,
  ProgramSummary,
} from "@/types/hust";

interface ProgramCompareViewProps {
  programs: ProgramSummary[];
}

const PRESET_COMPARISONS: Array<{ label: string; codes: string[] }> = [
  { label: "IT1 vs IT2", codes: ["IT1", "IT2"] },
  { label: "IT1 vs EE2 vs ME1", codes: ["IT1", "EE2", "ME1"] },
  { label: "IT-E10 vs IT-E7", codes: ["IT-E10", "IT-E7"] },
  { label: "ET1 vs EE2", codes: ["ET1", "EE2"] },
];

const COLUMN_ACCENTS = [
  {
    headerBg: "bg-[#c8102e]",
    softBg: "bg-rose-50/70",
    border: "border-rose-200",
    text: "text-[#9e0b22]",
    pill: "bg-rose-100 text-[#9e0b22]",
  },
  {
    headerBg: "bg-sky-700",
    softBg: "bg-sky-50/70",
    border: "border-sky-200",
    text: "text-sky-800",
    pill: "bg-sky-100 text-sky-800",
  },
  {
    headerBg: "bg-emerald-700",
    softBg: "bg-emerald-50/70",
    border: "border-emerald-200",
    text: "text-emerald-800",
    pill: "bg-emerald-100 text-emerald-800",
  },
];

export function ProgramCompareView({ programs }: ProgramCompareViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const programMap = useMemo(() => {
    const map = new Map<string, ProgramSummary>();
    for (const p of programs) {
      map.set(p.programCode.toUpperCase(), p);
    }
    return map;
  }, [programs]);

  // Parse initial codes & mode from URL query params
  const initialCodes = useMemo(() => {
    const raw = searchParams.get("codes");
    if (raw) {
      const parsed = raw
        .split(",")
        .map((c) => c.trim().toUpperCase())
        .filter((c, i, arr) => c && programMap.has(c) && arr.indexOf(c) === i)
        .slice(0, 3);
      if (parsed.length === 1) {
        const fallback = parsed[0] === "IT1" ? "IT2" : "IT1";
        if (programMap.has(fallback)) return [parsed[0], fallback];
      }
      if (parsed.length >= 2) return parsed;
    }
    const defaults = ["IT1", "IT2"].filter((c) => programMap.has(c));
    if (defaults.length === 2) return defaults;
    return programs.slice(0, 2).map((p) => p.programCode);
  }, [searchParams, programMap, programs]);

  const initialMode: CompareMode =
    searchParams.get("mode") === "group" ? "group" : "semester";

  const [selectedCodes, setSelectedCodes] = useState<string[]>(initialCodes);
  const [compareMode, setCompareMode] = useState<CompareMode>(initialMode);
  const [courseFilter, setCourseFilter] = useState<CompareCourseFilter>("all");
  const [courseSearch, setCourseSearch] = useState("");
  const [pickerSlot, setPickerSlot] = useState<number | null>(null);
  const [activeCourseDetail, setActiveCourseDetail] = useState<CourseModalBasicInfo | null>(null);

  // Cache fetched curricula in memory
  const cacheRef = useRef<Map<string, ProgramCurriculum>>(new Map());
  const [curriculaMap, setCurriculaMap] = useState<
    Record<string, ProgramCurriculum>
  >({});
  const [loadingCodes, setLoadingCodes] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync URL cleanly when selection or mode changes
  function syncUrl(nextCodes: string[], nextMode: CompareMode) {
    const params = new URLSearchParams();
    params.set("codes", nextCodes.join(","));
    if (nextMode === "group") params.set("mode", "group");
    router.replace(`/so-sanh?${params.toString()}`, { scroll: false });
  }

  // Fetch missing curricula
  useEffect(() => {
    const missing = selectedCodes.filter((c) => !cacheRef.current.has(c));
    if (missing.length === 0) {
      queueMicrotask(() => {
        setLoadingCodes([]);
      });
      return;
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setLoadingCodes(missing);
        setErrorMsg(null);
      }
    });

    Promise.all(
      missing.map(async (code) => {
        const res = await fetch(`/api/curricula/${encodeURIComponent(code)}`);
        if (!res.ok) {
          throw new Error(`Không tải được CTĐT cho mã ${code}`);
        }
        const data = (await res.json()) as ProgramCurriculum;
        return { code, data };
      })
    )
      .then((results) => {
        if (cancelled) return;
        const updates: Record<string, ProgramCurriculum> = {};
        for (const { code, data } of results) {
          cacheRef.current.set(code, data);
          updates[code] = data;
        }
        setCurriculaMap((prev) => ({ ...prev, ...updates }));
        setLoadingCodes([]);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Đã có lỗi khi tải dữ liệu ngành"
        );
        setLoadingCodes([]);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCodes]);

  const selectedSummaries = useMemo(
    () =>
      selectedCodes
        .map((code) => programMap.get(code.toUpperCase()))
        .filter((p): p is ProgramSummary => Boolean(p)),
    [selectedCodes, programMap]
  );

  const selectedCurricula = useMemo(
    () =>
      selectedCodes
        .map((code) => curriculaMap[code.toUpperCase()])
        .filter((c): c is ProgramCurriculum => Boolean(c)),
    [selectedCodes, curriculaMap]
  );

  const allLoaded =
    selectedCodes.length >= 2 &&
    selectedCurricula.length === selectedCodes.length;

  const overlapStats = useMemo(
    () => (allLoaded ? computeCourseOverlap(selectedCurricula) : null),
    [allLoaded, selectedCurricula]
  );

  const rawRows = useMemo<CompareRow[]>(() => {
    if (!allLoaded) return [];
    return compareMode === "semester"
      ? alignCurriculaBySemester(selectedCurricula)
      : alignCurriculaByKnowledgeGroup(selectedCurricula);
  }, [allLoaded, compareMode, selectedCurricula]);

  const filteredRows = useMemo(() => {
    const q = normalizeVietnameseSearch(courseSearch);
    const sharedSet = overlapStats?.sharedAnyIds ?? new Set<string>();

    return rawRows
      .map((row) => {
        const nextCells = row.cells.map((cell) => {
          const courses = cell.courses.filter((c) => {
            const key = getCourseKey(c).toUpperCase();
            const isShared = sharedSet.has(key);
            if (courseFilter === "shared" && !isShared) return false;
            if (courseFilter === "unique" && isShared) return false;
            if (!q) return true;
            const hay = normalizeVietnameseSearch(
              `${c.courseId ?? ""} ${c.nameVi} ${c.nameEn}`
            );
            return hay.includes(q);
          });
          return {
            ...cell,
            filteredCourses: courses,
          };
        });

        const hasMatch = nextCells.some((c) => c.filteredCourses.length > 0);
        if (!hasMatch && (q || courseFilter !== "all")) return null;
        return {
          ...row,
          cells: nextCells,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
  }, [rawRows, courseSearch, courseFilter, overlapStats]);

  // Min/max overview highlights
  const minYearlyTuition = useMemo(() => {
    const vals = selectedSummaries
      .map((p) => p.tuition.yearlyMinVnd)
      .filter((v) => v > 0);
    return vals.length > 0 ? Math.min(...vals) : 0;
  }, [selectedSummaries]);

  const minCredits = useMemo(() => {
    const vals = selectedSummaries
      .map((p) => p.totalCredits)
      .filter((v) => v > 0);
    return vals.length > 0 ? Math.min(...vals) : 0;
  }, [selectedSummaries]);

  function handleSelectCode(slotIndex: number, newCode: string) {
    const upper = newCode.toUpperCase();
    const next = [...selectedCodes];
    if (slotIndex < next.length) {
      next[slotIndex] = upper;
    } else if (next.length < 3) {
      next.push(upper);
    }
    const deduped = next.filter((c, i, arr) => arr.indexOf(c) === i);
    setSelectedCodes(deduped);
    syncUrl(deduped, compareMode);
    setPickerSlot(null);
  }

  function handleRemoveSlot(index: number) {
    if (selectedCodes.length <= 2) return;
    const next = selectedCodes.filter((_, i) => i !== index);
    setSelectedCodes(next);
    syncUrl(next, compareMode);
  }

  function handleAddSlot() {
    if (selectedCodes.length >= 3) return;
    setPickerSlot(selectedCodes.length);
  }

  function handleApplyPreset(codes: string[]) {
    const valid = codes.filter((c) => programMap.has(c.toUpperCase()));
    if (valid.length >= 2) {
      setSelectedCodes(valid);
      syncUrl(valid, compareMode);
    }
  }

  function handleModeChange(mode: CompareMode) {
    setCompareMode(mode);
    syncUrl(selectedCodes, mode);
  }

  const gridColsClass =
    selectedSummaries.length === 3
      ? "grid-cols-1 md:grid-cols-3"
      : "grid-cols-1 md:grid-cols-2";

  return (
    <div className="space-y-6">
      {/* Selector Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#c8102e] text-white">
              <GitCompareArrows className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                Chọn 2 hoặc 3 chương trình đào tạo để so sánh
              </h2>
              <p className="text-xs text-slate-500">
                Link so sánh tự động đồng bộ trên URL để bạn chia sẻ trực tiếp
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500">
              Gợi ý nhanh:
            </span>
            {PRESET_COMPARISONS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleApplyPreset(preset.codes)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Selected Program Slots */}
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {selectedSummaries.map((prog, idx) => {
            const accent = COLUMN_ACCENTS[idx] ?? COLUMN_ACCENTS[0];
            const tierInfo = TIER_META[prog.programTier];
            return (
              <div
                key={`${prog.programCode}-${idx}`}
                className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 ${accent.border} ${accent.softBg}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-lg px-2 py-0.5 font-mono text-xs font-bold text-white ${accent.headerBg}`}
                      >
                        {prog.programCode}
                      </span>
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                        {SCHOOL_LABELS[prog.schoolCode]?.short}
                      </span>
                      <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200">
                        {tierInfo.shortLabel}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-sm font-bold text-slate-900">
                      {prog.nameVi}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPickerSlot(idx)}
                      title="Đổi ngành"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                    >
                      Đổi
                    </button>
                    {selectedSummaries.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(idx)}
                        aria-label={`Xóa ${prog.programCode} khỏi so sánh`}
                        className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {selectedSummaries.length < 3 && (
            <button
              type="button"
              onClick={handleAddSlot}
              className="flex min-h-[82px] items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-3 text-sm font-semibold text-slate-600 transition-colors hover:border-[#c8102e] hover:bg-rose-50/60 hover:text-[#c8102e]"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm ngành thứ 3 để so sánh</span>
            </button>
          )}
        </div>
      </section>

      {/* Top Overview Comparison Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
            <ArrowLeftRight className="h-4 w-4 text-[#c8102e]" />
            <span>Tổng quan so sánh</span>
          </h2>
          {overlapStats && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800 tabular-nums">
                {overlapStats.sharedAnyCount} môn trùng lặp ({overlapStats.jaccardPercent}% giao nhau)
              </span>
              {selectedSummaries.length === 3 && (
                <span className="rounded-full bg-sky-100 px-2.5 py-0.5 font-semibold text-sky-800 tabular-nums">
                  {overlapStats.sharedAllCount} môn chung cả 3 ngành
                </span>
              )}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-white">
                <th className="w-48 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Tiêu chí
                </th>
                {selectedSummaries.map((prog, idx) => {
                  const accent = COLUMN_ACCENTS[idx] ?? COLUMN_ACCENTS[0];
                  return (
                    <th key={prog.programCode} className="px-4 py-3 align-top">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold text-white ${accent.headerBg}`}
                        >
                          {prog.programCode}
                        </span>
                        <span className="font-bold text-slate-900">
                          {prog.nameVi}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-normal text-slate-500">
                        {prog.schoolName}
                      </p>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-slate-50/40">
                <td className="px-4 py-2.5 font-semibold text-slate-600">
                  Hệ đào tạo &amp; Ngôn ngữ
                </td>
                {selectedSummaries.map((prog) => {
                  const tierInfo = TIER_META[prog.programTier];
                  return (
                    <td key={prog.programCode} className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tierInfo.badgeClass}`}
                        >
                          {tierInfo.label}
                        </span>
                        <span className="text-xs text-slate-600">
                          • {prog.language || "Tiếng Việt"}
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600">
                  Thời gian &amp; Khối lượng
                </td>
                {selectedSummaries.map((prog) => {
                  const isMinCr =
                    prog.totalCredits > 0 && prog.totalCredits === minCredits;
                  return (
                    <td
                      key={prog.programCode}
                      className="px-4 py-2.5 tabular-nums"
                    >
                      <span className="font-bold text-slate-900">
                        {prog.totalCredits} TCHT
                      </span>
                      {isMinCr && (
                        <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          Ít TC nhất
                        </span>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">
                        {prog.durationYears} năm • {prog.curriculumCourseCount} học
                        phần • ~{prog.estimatedAvgTchpPerYear} TCHP/năm
                      </p>
                    </td>
                  );
                })}
              </tr>

              <tr className="bg-slate-50/40">
                <td className="px-4 py-2.5 font-semibold text-slate-600">
                  Đơn giá TCHP (2026–2027)
                </td>
                {selectedSummaries.map((prog) => {
                  const isDual =
                    prog.tuition.billingMode === "tchp" &&
                    prog.tuition.generalEdUnitPricePerTchp2026Vnd > 0 &&
                    prog.tuition.generalEdUnitPricePerTchp2026Vnd !==
                      prog.tuition.unitPricePerTchp2026Vnd;
                  return (
                    <td
                      key={prog.programCode}
                      className="px-4 py-2.5 tabular-nums"
                    >
                      <span className="font-bold text-slate-900">
                        {prog.tuition.billingMode === "semester_flat"
                          ? "Trọn gói theo kỳ"
                          : `${formatVnd(prog.tuition.unitPricePerTchp2026Vnd)} / TCHP`}
                      </span>
                      {isDual && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          Đại cương:{" "}
                          {formatVnd(prog.tuition.generalEdUnitPricePerTchp2026Vnd)}
                          /TCHP
                        </p>
                      )}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600">
                  Học phí / năm (QĐ 12006)
                </td>
                {selectedSummaries.map((prog) => {
                  const isCheapest =
                    minYearlyTuition > 0 &&
                    prog.tuition.yearlyMinVnd === minYearlyTuition;
                  return (
                    <td
                      key={prog.programCode}
                      className="px-4 py-2.5 tabular-nums"
                    >
                      <span
                        className={`font-bold ${
                          isCheapest ? "text-emerald-700" : "text-[#c8102e]"
                        }`}
                      >
                        {formatAnnualTuitionRange(
                          prog.tuition.yearlyMinVnd,
                          prog.tuition.yearlyMaxVnd
                        )}
                      </span>
                      {isCheapest && (
                        <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          Tiết kiệm nhất
                        </span>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatSemesterTuitionRange(
                          prog.tuition.semesterMinVnd,
                          prog.tuition.semesterMaxVnd
                        )}
                        {prog.tuition.computed?.totalDegreeTuitionVnd > 0 &&
                          ` • Cả khóa ~${formatVnd(prog.tuition.computed.totalDegreeTuitionVnd)}`}
                      </p>
                    </td>
                  );
                })}
              </tr>

              <tr className="bg-slate-50/40">
                <td className="px-4 py-2.5 font-semibold text-slate-600">
                  Ưu tiên Học bổng STEM
                </td>
                {selectedSummaries.map((prog) => (
                  <td key={prog.programCode} className="px-4 py-2.5">
                    {prog.stemEligibility.eligible ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800 tabular-nums">
                        <Award className="h-3.5 w-3.5" />
                        Có ({formatVnd(prog.stemEligibility.stipendMonthlyVnd)}/tháng)
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">
                        Xét HB KKHT theo quỹ trường
                      </span>
                    )}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-600">
                  Môn chung / Riêng
                </td>
                {selectedSummaries.map((prog) => {
                  const shared =
                    overlapStats?.sharedCountByCode[prog.programCode] ?? 0;
                  const unique =
                    overlapStats?.uniqueCountByCode[prog.programCode] ?? 0;
                  return (
                    <td
                      key={prog.programCode}
                      className="px-4 py-2.5 tabular-nums"
                    >
                      {overlapStats ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                            {shared} chung
                          </span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            {unique} riêng
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Đang tính...</span>
                      )}
                    </td>
                  );
                })}
              </tr>

              <tr className="bg-slate-50/40">
                <td className="px-4 py-2.5 font-semibold text-slate-600">
                  Thao tác nhanh
                </td>
                {selectedSummaries.map((prog) => (
                  <td key={prog.programCode} className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/nganh/${prog.programCode}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>Chi tiết</span>
                      </Link>
                      <Link
                        href={`/nganh/${prog.programCode}/lo-trinh`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#c8102e] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#9e0b22]"
                      >
                        <KanbanSquare className="h-3.5 w-3.5" />
                        <span>Lộ trình</span>
                      </Link>
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Mode & Filter Controls */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Chế độ so sánh"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5"
        >
          <button
            type="button"
            onClick={() => handleModeChange("semester")}
            aria-pressed={compareMode === "semester"}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              compareMode === "semester"
                ? "bg-white text-[#c8102e] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ListChecks className="h-4 w-4" />
            <span>So sánh theo Học kỳ</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeChange("group")}
            aria-pressed={compareMode === "group"}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              compareMode === "group"
                ? "bg-white text-[#c8102e] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>So sánh theo Nhóm môn</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={courseSearch}
              onChange={(e) => setCourseSearch(e.target.value)}
              placeholder="Tìm mã hoặc tên môn..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:outline-none"
            />
            {courseSearch && (
              <button
                type="button"
                onClick={() => setCourseSearch("")}
                aria-label="Xóa tìm kiếm"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs">
            {(
              [
                ["all", "Tất cả"],
                ["shared", "Môn chung"],
                ["unique", "Môn riêng"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCourseFilter(val)}
                className={`rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                  courseFilter === val
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Loading / Error states */}
      {loadingCodes.length > 0 && (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-[#c8102e]" />
          <span>
            Đang tải dữ liệu chương trình đào tạo: {loadingCodes.join(", ")}...
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Side-by-side Comparison Rows */}
      {allLoaded && loadingCodes.length === 0 && (
        <div className="space-y-4">
          {filteredRows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Không tìm thấy học phần nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            filteredRows.map((row) => {
              const sharedSet = overlapStats?.sharedAnyIds ?? new Set<string>();
              const sharedAllSet =
                overlapStats?.sharedAllIds ?? new Set<string>();

              return (
                <details
                  key={row.rowKey}
                  open
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                >
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 transition-colors hover:bg-slate-100/80 sm:px-5">
                    <div className="flex items-start gap-2.5">
                      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 -rotate-90 text-slate-500 transition-transform group-open:rotate-0" />
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                          {row.title}
                        </h3>
                        {row.subtitle && (
                          <p className="text-xs text-slate-500">{row.subtitle}</p>
                        )}
                      </div>
                    </div>

                    {row.sharedCourseIdsInRow.length > 0 && (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums">
                        {row.sharedCourseIdsInRow.length} môn giống nhau trong mục
                        này
                      </span>
                    )}
                  </summary>

                  <div
                    className={`grid gap-px border-t border-slate-200 bg-slate-200 ${gridColsClass}`}
                  >
                    {row.cells.map((cell, idx) => {
                      const accent = COLUMN_ACCENTS[idx] ?? COLUMN_ACCENTS[0];
                      return (
                        <div
                          key={cell.programCode}
                          className="flex flex-col bg-white p-3.5"
                        >
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-2">
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${accent.pill}`}
                            >
                              {cell.programCode}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tabular-nums">
                              <span className="text-slate-700">
                                {cell.filteredCourses.length} HP •{" "}
                                {cell.totalCredits} TC
                              </span>
                              <span className="text-[#c8102e]">
                                {cell.totalTchp} TCHP
                              </span>
                              {cell.totalTuitionVnd > 0 && (
                                <span className="text-slate-500">
                                  ({formatVnd(cell.totalTuitionVnd)})
                                </span>
                              )}
                            </div>
                          </div>

                          {cell.filteredCourses.length === 0 ? (
                            <p className="py-4 text-center text-xs text-slate-400">
                              Không có học phần
                            </p>
                          ) : (
                            <ul className="space-y-1.5">
                              {cell.filteredCourses.map(
                                (course: CurriculumCourse, cIdx: number) => {
                                  const ck = getCourseKey(course).toUpperCase();
                                  const isSharedAll =
                                    selectedSummaries.length === 3 &&
                                    sharedAllSet.has(ck);
                                  const isSharedAny = sharedSet.has(ck);

                                  return (
                                    <li
                                      key={`${cell.programCode}-${ck}-${cIdx}`}
                                      onClick={() => {
                                        if (!course.courseId) return;
                                        setActiveCourseDetail({
                                          courseId: course.courseId,
                                          nameVi: course.nameVi,
                                          nameEn: course.nameEn,
                                          credits: course.credits,
                                          creditInfo: course.creditInfo,
                                          tchp: course.tchp,
                                          outlineUrl: course.outlineUrl,
                                          examWeight: course.examWeight,
                                        });
                                      }}
                                      className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                                        course.courseId ? "cursor-pointer hover:border-[#c8102e]" : ""
                                      } ${
                                        isSharedAny
                                          ? "border-emerald-200 bg-emerald-50/70"
                                          : "border-slate-200 bg-slate-50/40"
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1">
                                            <span className="font-mono text-[11px] font-bold text-slate-900">
                                              {course.courseId ?? "—"}
                                            </span>
                                            {isSharedAny && (
                                              <span className="rounded bg-emerald-200/80 px-1 py-0.5 text-[9.5px] font-bold text-emerald-900">
                                                {isSharedAll
                                                  ? "Chung cả 3"
                                                  : "Môn chung"}
                                              </span>
                                            )}
                                            {!course.mandatory && (
                                              <span className="rounded bg-purple-100 px-1 py-0.5 text-[9.5px] font-semibold text-purple-800">
                                                Tự chọn
                                              </span>
                                            )}
                                          </div>
                                          <p className="mt-0.5 text-[11.5px] leading-snug text-slate-800">
                                            {course.nameVi}
                                          </p>
                                        </div>

                                        <div className="shrink-0 text-right tabular-nums">
                                          <span className="block text-[11px] font-bold text-slate-800">
                                            {course.credits} TC
                                          </span>
                                          <span className="block text-[10px] font-semibold text-[#c8102e]">
                                            {course.tchp} TCHP
                                          </span>
                                        </div>
                                      </div>
                                    </li>
                                  );
                                }
                              )}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </details>
              );
            })
          )}
        </div>
      )}

      <CourseDetailModal
        course={activeCourseDetail}
        onClose={() => setActiveCourseDetail(null)}
      />

      {/* Program Picker Modal */}
      {pickerSlot !== null && (
        <ProgramPickerModal
          programs={programs}
          selectedCodes={selectedCodes}
          onClose={() => setPickerSlot(null)}
          onSelect={(code) => handleSelectCode(pickerSlot, code)}
        />
      )}
    </div>
  );
}

function ProgramPickerModal({
  programs,
  selectedCodes,
  onClose,
  onSelect,
}: {
  programs: ProgramSummary[];
  selectedCodes: string[];
  onClose: () => void;
  onSelect: (code: string) => void;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const filtered = useMemo(() => {
    const q = normalizeVietnameseSearch(query);
    if (!q) return programs;
    return programs.filter((p) => {
      const hay = normalizeVietnameseSearch(
        `${p.programCode} ${p.nameVi} ${p.nameEn} ${p.schoolName} ${SCHOOL_LABELS[p.schoolCode]?.short ?? ""}`
      );
      return hay.includes(q);
    });
  }, [programs, query]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chọn chương trình đào tạo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-base font-bold text-slate-900">
            Chọn ngành / CTĐT
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-100 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Gõ mã ngành (IT1, EE2, ME1...) hoặc tên ngành..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-[#c8102e] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto px-2 py-2">
          {filtered.map((p) => {
            const isAlreadySelected = selectedCodes.includes(
              p.programCode.toUpperCase()
            );
            return (
              <li key={p.programCode}>
                <button
                  type="button"
                  disabled={isAlreadySelected}
                  onClick={() => onSelect(p.programCode)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#c8102e]">
                        {p.programCode}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {p.nameVi}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {SCHOOL_LABELS[p.schoolCode]?.short} •{" "}
                      {TIER_META[p.programTier].shortLabel} • {p.totalCredits} TC
                    </p>
                  </div>
                  {isAlreadySelected && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      <Check className="h-3 w-3" />
                      Đang chọn
                    </span>
                  )}
                </button>
              </li>
            );
          })}
          {filtered.length === 0 && (
            <li className="py-8 text-center text-sm text-slate-400">
              Không tìm thấy ngành phù hợp.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
