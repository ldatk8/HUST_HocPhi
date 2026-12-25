"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Dumbbell,
  ExternalLink,
  Filter,
  GraduationCap,
  Info,
  Layers,
  ListChecks,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  buildDefaultTuitionSelection,
  calculateSelectedTuition,
  countSelectedQuotas,
  getCourseKey,
  groupCurriculumCourses,
  isPeCourse,
  parseCreditBreakdown,
  type CourseGroup,
  type CourseSubGroup,
  type CurriculumModuleInfo,
  type DefaultTuitionSelectionResult,
  type SelectedQuotaStatus,
  type StudyMultiplierOption,
} from "@/lib/calculators/tuition";
import {
  CourseDetailModal,
  type CourseModalBasicInfo,
} from "@/components/course-detail-modal";
import { TuitionFormulaTooltip } from "@/components/tuition-formula-tooltip";
import { formatVnd, normalizeVietnameseSearch } from "@/lib/formatters";
import type { CurriculumCourse, ProgramCurriculum } from "@/types/hust";

interface CurriculumTuitionViewerProps {
  curriculum: ProgramCurriculum;
}

type SelectionScope = "full_default" | "semester" | "custom";

interface ModuleColorTheme {
  badge: string;
  pillSolid: string;
  headerBg: string;
  borderLeft: string;
  cardBorder: string;
  cardActive: string;
  btnSelect: string;
  btnSelected: string;
}

const MODULE_THEMES: ModuleColorTheme[] = [
  {
    badge: "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200",
    pillSolid: "bg-indigo-600 text-white",
    headerBg: "bg-indigo-50/75 text-indigo-950",
    borderLeft: "border-l-4 border-l-indigo-500",
    cardBorder: "border-indigo-200/90 hover:border-indigo-400",
    cardActive: "border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/20",
    btnSelect:
      "border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-600 hover:text-white",
    btnSelected: "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700",
  },
  {
    badge: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
    pillSolid: "bg-emerald-600 text-white",
    headerBg: "bg-emerald-50/75 text-emerald-950",
    borderLeft: "border-l-4 border-l-emerald-500",
    cardBorder: "border-emerald-200/90 hover:border-emerald-400",
    cardActive: "border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20",
    btnSelect:
      "border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-600 hover:text-white",
    btnSelected:
      "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700",
  },
  {
    badge: "bg-violet-50 text-violet-800 ring-1 ring-violet-200",
    pillSolid: "bg-violet-600 text-white",
    headerBg: "bg-violet-50/75 text-violet-950",
    borderLeft: "border-l-4 border-l-violet-500",
    cardBorder: "border-violet-200/90 hover:border-violet-400",
    cardActive: "border-violet-600 bg-violet-50/70 ring-2 ring-violet-500/20",
    btnSelect:
      "border-violet-200 bg-white text-violet-800 hover:bg-violet-600 hover:text-white",
    btnSelected: "border-violet-600 bg-violet-600 text-white hover:bg-violet-700",
  },
  {
    badge: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
    pillSolid: "bg-sky-600 text-white",
    headerBg: "bg-sky-50/75 text-sky-950",
    borderLeft: "border-l-4 border-l-sky-500",
    cardBorder: "border-sky-200/90 hover:border-sky-400",
    cardActive: "border-sky-600 bg-sky-50/70 ring-2 ring-sky-500/20",
    btnSelect:
      "border-sky-200 bg-white text-sky-800 hover:bg-sky-600 hover:text-white",
    btnSelected: "border-sky-600 bg-sky-600 text-white hover:bg-sky-700",
  },
  {
    badge: "bg-amber-50 text-amber-900 ring-1 ring-amber-300",
    pillSolid: "bg-amber-600 text-white",
    headerBg: "bg-amber-50/80 text-amber-950",
    borderLeft: "border-l-4 border-l-amber-500",
    cardBorder: "border-amber-200/90 hover:border-amber-400",
    cardActive: "border-amber-600 bg-amber-50/70 ring-2 ring-amber-500/20",
    btnSelect:
      "border-amber-300 bg-white text-amber-900 hover:bg-amber-600 hover:text-white",
    btnSelected: "border-amber-600 bg-amber-600 text-white hover:bg-amber-700",
  },
  {
    badge: "bg-teal-50 text-teal-800 ring-1 ring-teal-200",
    pillSolid: "bg-teal-600 text-white",
    headerBg: "bg-teal-50/75 text-teal-950",
    borderLeft: "border-l-4 border-l-teal-500",
    cardBorder: "border-teal-200/90 hover:border-teal-400",
    cardActive: "border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/20",
    btnSelect:
      "border-teal-200 bg-white text-teal-800 hover:bg-teal-600 hover:text-white",
    btnSelected: "border-teal-600 bg-teal-600 text-white hover:bg-teal-700",
  },
];

function getModuleTheme(colorIndex: number | undefined): ModuleColorTheme {
  const safeIdx = Math.abs(colorIndex ?? 0) % MODULE_THEMES.length;
  return MODULE_THEMES[safeIdx];
}

const STUDY_MODES: Array<{
  value: StudyMultiplierOption;
  label: string;
  desc: string;
}> = [
  {
    value: 1,
    label: "1.0× Theo KH / Học lại thường",
    desc: "Mức chuẩn Mục I.1–I.5 Phụ lục I QĐ 12006",
  },
  {
    value: 1.5,
    label: "1.5× Học kỳ hè / Lớp 10–19 SV",
    desc: "Áp dụng kỳ hè hoặc lớp mở riêng ít sinh viên",
  },
  {
    value: 2,
    label: "2.0× Lớp riêng < 10 SV",
    desc: "Lớp học lại ngoài kế hoạch dưới 10 sinh viên",
  },
];

export function CurriculumTuitionViewer({
  curriculum,
}: CurriculumTuitionViewerProps) {
  const {
    hasSemesterPlan,
    semesterGroups,
    knowledgeBlockGroups,
    modules,
    moduleByCourseKey,
    softSkillPoolKeys,
  } = useMemo(() => groupCurriculumCourses(curriculum), [curriculum]);

  // Deduplicate courses by stable selection key for accurate tuition calculation
  const uniqueCourses = useMemo(() => {
    const map = new Map<string, CurriculumCourse>();
    for (const c of curriculum.courses) {
      const key = getCourseKey(c);
      if (!map.has(key)) {
        map.set(key, c);
      }
    }
    return Array.from(map.values());
  }, [curriculum.courses]);

  // Default preload: all mandatory core + 5 PE courses + 3 Soft-Skill courses
  const defaultSelection = useMemo<DefaultTuitionSelectionResult>(
    () => buildDefaultTuitionSelection(curriculum),
    [curriculum]
  );

  const [groupingMode, setGroupingMode] = useState<"semester" | "block">(
    hasSemesterPlan ? "semester" : "block"
  );
  const [courseSearch, setCourseSearch] = useState("");
  const [rateFilter, setRateFilter] = useState<"all" | "general" | "major">(
    "all"
  );
  const [activeModuleFilter, setActiveModuleFilter] = useState<string | null>(
    null
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(defaultSelection.selectedKeys)
  );
  const [selectionScope, setSelectionScope] =
    useState<SelectionScope>("full_default");
  const [activeSemesterId, setActiveSemesterId] = useState<string | null>(null);
  const [studyMultiplier, setStudyMultiplier] =
    useState<StudyMultiplierOption>(1);
  const [includePartnerFee, setIncludePartnerFee] = useState<boolean>(
    curriculum.tuition.partnerFeePerYearVnd > 0
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [activeCourseDetail, setActiveCourseDetail] =
    useState<CourseModalBasicInfo | null>(null);

  const deferredSearch = useDeferredValue(courseSearch);

  const isDualRateProgram =
    curriculum.tuition.billingMode === "tchp" &&
    curriculum.tuition.generalEdUnitPricePerTchp2026Vnd > 0 &&
    curriculum.tuition.generalEdUnitPricePerTchp2026Vnd !==
      curriculum.tuition.unitPricePerTchp2026Vnd;

  const activeRawGroups =
    groupingMode === "semester" ? semesterGroups : knowledgeBlockGroups;

  const activeModuleObj = useMemo(
    () => modules.find((m) => m.id === activeModuleFilter) ?? null,
    [modules, activeModuleFilter]
  );

  const filteredGroups = useMemo<CourseGroup[]>(() => {
    const q = normalizeVietnameseSearch(deferredSearch);

    return activeRawGroups
      .map((group) => {
        const filteredCourses = group.courses.filter((course) => {
          const cKey = getCourseKey(course);

          if (activeModuleFilter) {
            const mod = moduleByCourseKey.get(cKey);
            if (!mod || mod.id !== activeModuleFilter) return false;
          }

          if (rateFilter === "general") {
            const isGen =
              course.unitPriceVnd > 0 &&
              course.unitPriceVnd < curriculum.tuition.unitPricePerTchp2026Vnd;
            if (!isGen) return false;
          } else if (rateFilter === "major") {
            if (
              course.unitPriceVnd < curriculum.tuition.unitPricePerTchp2026Vnd
            ) {
              return false;
            }
          }

          if (!q) return true;
          const mod = moduleByCourseKey.get(cKey);
          const haystack = normalizeVietnameseSearch(
            `${course.courseId ?? ""} ${course.nameVi} ${course.nameEn} ${course.block} ${course.subBlock} ${mod?.title ?? ""} ${mod?.shortTag ?? ""}`
          );
          return haystack.includes(q);
        });

        let totalCredits = 0;
        let totalTchp = 0;
        let totalEstimatedVnd = 0;
        for (const c of filteredCourses) {
          totalCredits += c.credits;
          totalTchp += c.tchp;
          totalEstimatedVnd += c.estimatedTuitionVnd;
        }

        const filteredKeySet = new Set(
          filteredCourses.map(
            (c) => `${getCourseKey(c)}|${c.semester ?? ""}|${c.subBlock ?? ""}`
          )
        );
        const filteredSubGroups = group.subGroups
          ?.map((sg) => ({
            ...sg,
            courses: sg.courses.filter((c) =>
              filteredKeySet.has(
                `${getCourseKey(c)}|${c.semester ?? ""}|${c.subBlock ?? ""}`
              )
            ),
          }))
          .filter((sg) => sg.courses.length > 0);

        return {
          ...group,
          courseCount: filteredCourses.length,
          totalCredits: Math.round(totalCredits * 10) / 10,
          totalTchp: Math.round(totalTchp * 10) / 10,
          totalEstimatedVnd,
          subGroups: filteredSubGroups,
          courses: filteredCourses,
        };
      })
      .filter((group) => group.courses.length > 0);
  }, [
    activeRawGroups,
    activeModuleFilter,
    moduleByCourseKey,
    deferredSearch,
    rateFilter,
    curriculum.tuition.unitPricePerTchp2026Vnd,
  ]);

  const calculation = useMemo(
    () =>
      calculateSelectedTuition(uniqueCourses, selectedIds, {
        studyMultiplier,
        includePartnerFeeSemester: includePartnerFee,
        partnerFeePerYearVnd: curriculum.tuition.partnerFeePerYearVnd,
        majorUnitPriceVnd: curriculum.tuition.unitPricePerTchp2026Vnd,
      }),
    [
      uniqueCourses,
      selectedIds,
      studyMultiplier,
      includePartnerFee,
      curriculum.tuition.partnerFeePerYearVnd,
      curriculum.tuition.unitPricePerTchp2026Vnd,
    ]
  );

  const quotaStatus = useMemo<SelectedQuotaStatus>(
    () => countSelectedQuotas(uniqueCourses, selectedIds, defaultSelection),
    [uniqueCourses, selectedIds, defaultSelection]
  );

  const selectedCoursesList = useMemo(
    () => uniqueCourses.filter((c) => selectedIds.has(getCourseKey(c))),
    [uniqueCourses, selectedIds]
  );

  const isFullDegreeView =
    selectionScope === "full_default" || calculation.totalCredits > 36;

  function openCourseDetail(course: CurriculumCourse) {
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
  }

  function toggleCourse(courseKey: string) {
    setSelectionScope((prev) =>
      prev === "semester" ? "semester" : "custom"
    );
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(courseKey)) {
        next.delete(courseKey);
      } else {
        next.add(courseKey);
      }
      return next;
    });
  }

  function selectCourseKeys(keys: string[]) {
    setSelectionScope("custom");
    setActiveSemesterId(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const k of keys) next.add(k);
      return next;
    });
  }

  function deselectCourseKeys(keys: string[]) {
    setSelectionScope("custom");
    setActiveSemesterId(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const k of keys) next.delete(k);
      return next;
    });
  }

  function selectGroup(courses: CurriculumCourse[]) {
    selectCourseKeys(courses.map((c) => getCourseKey(c)));
  }

  function deselectGroup(courses: CurriculumCourse[]) {
    deselectCourseKeys(courses.map((c) => getCourseKey(c)));
  }

  function toggleModuleSelection(mod: CurriculumModuleInfo) {
    const allSelected = mod.courseKeys.every((k) => selectedIds.has(k));
    if (allSelected) {
      deselectCourseKeys(mod.courseKeys);
    } else {
      selectCourseKeys(mod.courseKeys);
    }
  }

  function loadExactSemester(semGroup: CourseGroup) {
    setSelectedIds(new Set(semGroup.courses.map((c) => getCourseKey(c))));
    setSelectionScope("semester");
    setActiveSemesterId(semGroup.id);
  }

  function loadFullDegreeDefault() {
    setSelectedIds(new Set(defaultSelection.selectedKeys));
    setSelectionScope("full_default");
    setActiveSemesterId(null);
  }

  function clearAllSelected() {
    setSelectedIds(new Set());
    setSelectionScope("custom");
    setActiveSemesterId(null);
  }

  async function handleCopySummary() {
    const lines = [
      `Dự tính học phí HUST — ${curriculum.programCode} (${curriculum.nameVi})`,
      `Hệ số lớp học: ${studyMultiplier}x`,
      ...selectedCoursesList.map(
        (c) =>
          `- ${c.courseId ?? "HP"} | ${c.nameVi} | ${c.credits} TCHT | ${c.tchp} TCHP | ${formatVnd(c.estimatedTuitionVnd * studyMultiplier)}`
      ),
      `Tổng TCHT: ${calculation.totalCredits} | Tổng TCHP: ${calculation.totalTchp}`,
      calculation.partnerFeeVnd > 0
        ? `Phí đối tác/kỳ: ${formatVnd(calculation.partnerFeeVnd)}`
        : "",
      `TỔNG HỌC PHÍ DỰ KIẾN: ${formatVnd(calculation.grandTotalVnd)}`,
    ].filter(Boolean);

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Curriculum Explorer */}
      <div className="space-y-4 lg:col-span-8">
        {/* Toolbar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Tìm mã học phần (MI1111, IT3010...), tên môn hoặc tên Mô-đun..."
                aria-label="Tìm học phần trong chương trình đào tạo"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-8 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
              />
              {courseSearch && (
                <button
                  type="button"
                  onClick={() => setCourseSearch("")}
                  aria-label="Xóa tìm kiếm học phần"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Kiểu phân nhóm môn học"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                disabled={!hasSemesterPlan}
                onClick={() => setGroupingMode("semester")}
                aria-pressed={groupingMode === "semester"}
                title={
                  hasSemesterPlan
                    ? "Hiển thị lộ trình theo Học kỳ 1..8"
                    : "Chương trình gốc không đánh số học kỳ cố định"
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] disabled:cursor-not-allowed disabled:opacity-45 ${
                  groupingMode === "semester"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Theo Học kỳ</span>
              </button>
              <button
                type="button"
                onClick={() => setGroupingMode("block")}
                aria-pressed={groupingMode === "block"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] ${
                  groupingMode === "block"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Theo Nhóm học phần</span>
              </button>
            </div>
          </div>

          {/* Quick Presets & Dual-rate Filter */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500">
                Nạp nhanh:
              </span>
              <button
                type="button"
                onClick={loadFullDegreeDefault}
                aria-pressed={selectionScope === "full_default"}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] ${
                  selectionScope === "full_default"
                    ? "border-[#c8102e] bg-[#c8102e] text-white shadow-xs"
                    : "border-rose-200 bg-rose-50/80 text-[#9e0b22] hover:bg-rose-100"
                }`}
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>
                  Mặc định trọn khóa (BB
                  {defaultSelection.peTargetCount > 0
                    ? ` + ${defaultSelection.peTargetCount} GDTC`
                    : ""}
                  {defaultSelection.softSkillTargetCount > 0
                    ? ` + ${defaultSelection.softSkillTargetCount} KNM`
                    : ""}
                  )
                </span>
              </button>
              {hasSemesterPlan &&
                semesterGroups
                  .filter((g) => g.id !== "sem-unassigned")
                  .slice(0, 10)
                  .map((sem) => {
                    const isActiveSem =
                      selectionScope === "semester" &&
                      activeSemesterId === sem.id;
                    return (
                      <button
                        key={sem.id}
                        type="button"
                        onClick={() => loadExactSemester(sem)}
                        aria-pressed={isActiveSem}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] ${
                          isActiveSem
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
                        }`}
                      >
                        {sem.title.replace("Học kỳ ", "Kỳ ")}
                      </button>
                    );
                  })}
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={clearAllSelected}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Xóa chọn</span>
                </button>
              )}
            </div>

            {isDualRateProgram && (
              <div className="flex items-center gap-1 text-xs">
                <span className="text-slate-500">Đơn giá:</span>
                {(
                  [
                    ["all", "Tất cả"],
                    [
                      "general",
                      `Đại cương (${formatVnd(curriculum.tuition.generalEdUnitPricePerTchp2026Vnd)})`,
                    ],
                    [
                      "major",
                      `Chuyên ngành (${formatVnd(curriculum.tuition.unitPricePerTchp2026Vnd)})`,
                    ],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRateFilter(val)}
                    aria-pressed={rateFilter === val}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      rateFilter === val
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Module Filter Chip */}
          {activeModuleObj && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-950">
              <div className="flex items-center gap-2">
                <Filter className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                <span>
                  Đang lọc riêng:{" "}
                  <strong>
                    {activeModuleObj.shortTag} — {activeModuleObj.shortTitle}
                  </strong>{" "}
                  ({activeModuleObj.courseCount} HP ·{" "}
                  {activeModuleObj.totalCredits} TC)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveModuleFilter(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>Xem lại tất cả môn</span>
              </button>
            </div>
          )}
        </div>

        {/* Beginner-Friendly Mandatory Tuition Note (for HS / Tân SV chưa học HUST) */}
        <div className="rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/90 via-white to-rose-50/40 p-4 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-xs">
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 space-y-2 text-xs leading-relaxed text-slate-700">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-slate-900">
                  Lưu ý cho học sinh / tân sinh viên tìm hiểu HUST
                </p>
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-[#9e0b22]">
                  Đã nạp sẵn phần bắt buộc
                </span>
              </div>
              <p>
                Hệ thống đã <strong>tự động tick sẵn</strong> toàn bộ{" "}
                <strong>
                  {defaultSelection.mandatoryCoreKeys.length} học phần bắt buộc
                </strong>
                {defaultSelection.peTargetCount > 0 && (
                  <>
                    {" "}
                    +{" "}
                    <strong>
                      {defaultSelection.peTargetCount} môn Giáo dục thể chất
                      (7,5 TCHP)
                    </strong>
                  </>
                )}
                {defaultSelection.softSkillTargetCount > 0 && (
                  <>
                    {" "}
                    +{" "}
                    <strong>
                      {defaultSelection.softSkillTargetCount} môn Kỹ năng mềm (6
                      TC)
                    </strong>
                  </>
                )}
                . Dù Thể dục và Kỹ năng mềm ghi là <em>&ldquo;Tự chọn&rdquo;</em>{" "}
                (được chọn môn mình thích trong danh mục), nhưng tại ĐHBK Hà Nội{" "}
                <strong className="text-[#9e0b22]">
                  bắt buộc phải tích lũy đủ để tốt nghiệp và đều có tính học phí
                </strong>
                .
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                {defaultSelection.peTargetCount > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${
                      quotaStatus.peSelected >= quotaStatus.peTarget
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    <Dumbbell className="h-3 w-3" aria-hidden="true" />
                    <span>
                      Thể dục: {quotaStatus.peSelected}/{quotaStatus.peTarget}{" "}
                      HP bắt buộc
                    </span>
                  </span>
                )}
                {defaultSelection.softSkillTargetCount > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${
                      quotaStatus.softSkillSelected >=
                      quotaStatus.softSkillTarget
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>
                      Kỹ năng mềm: {quotaStatus.softSkillSelected}/
                      {quotaStatus.softSkillTarget} HP bắt buộc
                    </span>
                  </span>
                )}
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                  GDQP-AN (MIL*) thu trọn gói riêng
                </span>
                {defaultSelection.remainingElectiveCredits > 0 &&
                  modules.length > 0 && (
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-semibold text-indigo-800 tabular-nums">
                      Cần chọn thêm ~{defaultSelection.remainingElectiveCredits}{" "}
                      TC từ Mô-đun bên dưới để đủ {curriculum.totalCredits} TC
                    </span>
                  )}
              </div>
            </div>
          </div>
        </div>

        {/* Interactive Specialization Module Explorer (shown when program has >= 2 Modules/Concentrations) */}
        {modules.length >= 2 && (
          <section
            aria-label="Danh sách các Mô-đun định hướng chuyên ngành"
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                  <Compass className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                    Các Mô-đun định hướng chuyên ngành ({modules.length} mô-đun)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Sinh viên thường chọn học trọn{" "}
                    <strong className="text-slate-900">
                      1 Mô-đun theo hướng yêu thích
                    </strong>{" "}
                    (không học tất cả). Bấm{" "}
                    <strong>&ldquo;+ Cộng mô-đun&rdquo;</strong> để cộng học
                    phí, hoặc bấm <strong>&ldquo;Xem môn&rdquo;</strong> để lọc
                    xem riêng các môn trong mô-đun đó.
                  </p>
                </div>
              </div>
              {activeModuleFilter && (
                <button
                  type="button"
                  onClick={() => setActiveModuleFilter(null)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Hiện tất cả mô-đun
                </button>
              )}
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {modules.map((mod) => {
                const theme = getModuleTheme(mod.colorIndex);
                const selectedInMod = mod.courseKeys.filter((k) =>
                  selectedIds.has(k)
                ).length;
                const allInModSelected =
                  mod.courseCount > 0 && selectedInMod === mod.courseCount;
                const isFiltered = activeModuleFilter === mod.id;

                return (
                  <div
                    key={mod.id}
                    className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-all ${theme.borderLeft} ${
                      isFiltered ? theme.cardActive : `bg-white ${theme.cardBorder}`
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveModuleFilter((prev) =>
                            prev === mod.id ? null : mod.id
                          )
                        }
                        aria-pressed={isFiltered}
                        aria-label={`Lọc xem riêng ${mod.title}`}
                        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e]"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${theme.pillSolid}`}
                          >
                            {mod.shortTag}
                          </span>
                          {mod.semesters.length > 0 && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                              Kỳ {mod.semesters.join(", ")}
                            </span>
                          )}
                          {selectedInMod > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 tabular-nums">
                              <CheckCircle2
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              {selectedInMod}/{mod.courseCount} HP
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs font-bold leading-snug text-slate-900 sm:text-[13px]">
                          {mod.shortTitle}
                        </p>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
                      <span className="font-medium text-slate-600 tabular-nums">
                        {mod.courseCount} HP · {mod.totalCredits} TC ·{" "}
                        <strong className="text-slate-900">
                          {mod.totalTchp} TCHP
                        </strong>
                        {curriculum.tuition.billingMode === "tchp" &&
                          mod.totalEstimatedVnd > 0 && (
                            <> · {formatVnd(mod.totalEstimatedVnd)}</>
                          )}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveModuleFilter((prev) =>
                              prev === mod.id ? null : mod.id
                            )
                          }
                          aria-pressed={isFiltered}
                          aria-label={`Lọc danh sách môn của ${mod.title}`}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                            isFiltered
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {isFiltered ? "Đang lọc" : "Xem môn"}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleModuleSelection(mod)}
                          aria-pressed={allInModSelected}
                          aria-label={
                            allInModSelected
                              ? `Bỏ chọn tất cả môn trong ${mod.title}`
                              : `Cộng cả ${mod.title} vào máy tính học phí`
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            allInModSelected
                              ? theme.btnSelected
                              : theme.btnSelect
                          }`}
                        >
                          {allInModSelected ? "✓ Đã chọn" : "+ Cộng mô-đun"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Course Groups using Native <details open> (Searchable via Ctrl+F; no heading inside <summary>) */}
        {filteredGroups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            Không có học phần nào khớp với bộ lọc hiện tại
            {courseSearch ? ` (“${courseSearch}”)` : ""}.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredGroups.map((group) => {
              const allGroupSelected = group.courses.every((c) =>
                selectedIds.has(getCourseKey(c))
              );
              const isBlockMode = groupingMode === "block";
              const isPeBlock =
                isBlockMode &&
                group.courses.length > 0 &&
                group.courses.every(isPeCourse);
              const isSoftSkillBlock =
                isBlockMode &&
                group.courses.some((c) =>
                  softSkillPoolKeys.has(getCourseKey(c))
                ) &&
                group.title.toLowerCase().includes("bổ trợ");

              const groupModules: CurriculumModuleInfo[] = [];
              if (!isBlockMode && group.id !== "sem-unassigned") {
                const seenModIds = new Set<string>();
                for (const c of group.courses) {
                  const mod = moduleByCourseKey.get(getCourseKey(c));
                  if (mod && !seenModIds.has(mod.id)) {
                    seenModIds.add(mod.id);
                    groupModules.push(mod);
                  }
                }
              }

              const targetDisplayCredits =
                isBlockMode && group.requiredCredits
                  ? group.requiredCredits
                  : group.totalCredits;
              const remainingElectiveReq =
                isBlockMode &&
                group.requiredCredits &&
                group.requiredCredits > group.mandatoryCredits
                  ? Math.round(
                      (group.requiredCredits - group.mandatoryCredits) * 10
                    ) / 10
                  : 0;

              const hasSubGroups =
                Boolean(group.subGroups && group.subGroups.length > 0) &&
                (isBlockMode || group.id === "sem-unassigned");

              return (
                <details
                  key={group.id}
                  open
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                >
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 bg-slate-50/90 px-4 py-3.5 transition-colors hover:bg-slate-100/80 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#c8102e] sm:px-5">
                    <div className="flex items-start gap-2.5">
                      <ChevronDown
                        aria-hidden="true"
                        className="mt-1 h-4 w-4 shrink-0 -rotate-90 text-slate-500 transition-transform group-open:rotate-0"
                      />
                      <div>
                        <span className="block text-sm font-bold text-slate-900 sm:text-base">
                          {group.title}
                          {isBlockMode &&
                            targetDisplayCredits > 0 &&
                            !isPeBlock && (
                              <span className="ml-1.5 font-mono text-xs font-semibold text-slate-500">
                                ({targetDisplayCredits}TC)
                              </span>
                            )}
                          {isPeBlock && (
                            <span className="ml-1.5 font-mono text-xs font-semibold text-[#9e0b22]">
                              (Bắt buộc 5 HP · 7,5 TCHP)
                            </span>
                          )}
                        </span>
                        {isBlockMode ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {isPeBlock ? (
                              <>
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums">
                                  Đang chọn {quotaStatus.peSelected}/
                                  {quotaStatus.peTarget} HP GDTC
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  · Danh mục đầy đủ {group.courseCount} môn thể
                                  thao HUST
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="rounded-full bg-sky-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800 tabular-nums">
                                  {targetDisplayCredits} tín chỉ
                                </span>
                                {group.mandatoryCredits > 0 && (
                                  <span className="rounded-full bg-rose-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#9e0b22] tabular-nums">
                                    {group.mandatoryCredits} TC bắt buộc
                                  </span>
                                )}
                                {remainingElectiveReq > 0 && (
                                  <span className="rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                                    Chọn {remainingElectiveReq} TC tự chọn
                                  </span>
                                )}
                                <span className="text-[11px] text-slate-500">
                                  · {group.courseCount} học phần
                                </span>
                              </>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            {group.subtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {isPeBlock ? (
                        <>
                          <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-700 ring-1 ring-slate-200 tabular-nums">
                            {group.courseCount} môn chọn 5
                          </span>
                          <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-bold text-[#c8102e] ring-1 ring-rose-200 tabular-nums">
                            7.5 TCHP / 5 HP
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-700 ring-1 ring-slate-200 tabular-nums">
                            {group.courseCount} HP · {group.totalCredits} TC
                          </span>
                          <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-bold text-[#c8102e] ring-1 ring-rose-200 tabular-nums">
                            {group.totalTchp} TCHP
                          </span>
                          {curriculum.tuition.billingMode === "tchp" && (
                            <span className="hidden rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white tabular-nums sm:inline-block">
                              {formatVnd(group.totalEstimatedVnd)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </summary>

                  {isPeBlock && (
                    <div className="flex items-start gap-2 border-t border-emerald-100 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-950 sm:px-5">
                      <Dumbbell
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                        aria-hidden="true"
                      />
                      <p>
                        <strong>Bắt buộc tích lũy đủ 5 học phần GDTC</strong>{" "}
                        (5 × 1,5 = <strong>7,5 TCHP</strong>) để đủ điều kiện
                        tốt nghiệp HUST. Hệ thống đã chọn sẵn{" "}
                        <strong>5 môn đại diện</strong> — bạn có thể bấm mở rộng
                        danh sách bên dưới để đổi sang môn thể thao khác cùng
                        mức học phí.
                      </p>
                    </div>
                  )}

                  {isSoftSkillBlock &&
                    defaultSelection.softSkillTargetCount > 0 && (
                      <div className="flex items-start gap-2 border-t border-teal-100 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-950 sm:px-5">
                        <Sparkles
                          className="mt-0.5 h-4 w-4 shrink-0 text-teal-700"
                          aria-hidden="true"
                        />
                        <p>
                          <strong>
                            Bắt buộc chọn đủ 3 học phần Kỹ năng mềm (6 TC)
                          </strong>{" "}
                          trong nhóm Kỹ năng mềm / Xã hội / Khởi nghiệp (cộng
                          môn Viết &amp; Trình bày kỹ thuật 3 TC nếu có). Đang
                          chọn{" "}
                          <strong className="tabular-nums">
                            {quotaStatus.softSkillSelected}/
                            {quotaStatus.softSkillTarget} HP
                          </strong>{" "}
                          kỹ năng mềm.
                        </p>
                      </div>
                    )}

                  {groupModules.length >= 2 && (
                    <div className="space-y-2 border-t border-indigo-100 bg-indigo-50/50 px-4 py-2.5 text-xs sm:px-5">
                      <p className="text-indigo-950">
                        <strong className="font-bold">
                          Học kỳ này chứa {groupModules.length} Mô-đun định
                          hướng song song
                        </strong>{" "}
                        — sinh viên chỉ học theo <strong>1 Mô-đun</strong> đã
                        chọn (nhấn vào Mô-đun để cộng/bỏ nhanh):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {groupModules.map((mod) => {
                          const theme = getModuleTheme(mod.colorIndex);
                          const allSel = mod.courseKeys.every((k) =>
                            selectedIds.has(k)
                          );
                          return (
                            <button
                              key={`${group.id}-${mod.id}`}
                              type="button"
                              onClick={() => toggleModuleSelection(mod)}
                              aria-pressed={allSel}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                allSel ? theme.btnSelected : theme.btnSelect
                              }`}
                            >
                              <span className="font-mono font-bold">
                                {mod.shortTag}
                              </span>
                              <span className="max-w-[180px] truncate">
                                {mod.shortTitle}
                              </span>
                              <span>{allSel ? "✓" : "+"}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {!isPeBlock && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 bg-white px-4 py-2 text-xs sm:px-5">
                      <span className="text-slate-500">
                        Nhấn vào hàng hoặc ô chọn để thêm môn · Rê chuột vào học
                        phí môn để xem công thức TCHP
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          allGroupSelected
                            ? deselectGroup(group.courses)
                            : selectGroup(group.courses)
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                          allGroupSelected
                            ? "bg-rose-50 text-[#c8102e] hover:bg-rose-100"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {allGroupSelected ? (
                          <>
                            <CheckSquare
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Bỏ chọn cả nhóm</span>
                          </>
                        ) : (
                          <>
                            <Square
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Chọn cả nhóm ({group.courseCount} môn)</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Render Sub-Groups (Modules, Soft Skills, PE Mandatory vs Elective) */}
                  {hasSubGroups && group.subGroups ? (
                    <div className="divide-y divide-slate-200">
                      {group.subGroups.map((sub: CourseSubGroup) => {
                        const subSelectedCount = sub.courses.filter((c) =>
                          selectedIds.has(getCourseKey(c))
                        ).length;
                        const allSubSelected =
                          sub.courses.length > 0 &&
                          subSelectedCount === sub.courses.length;
                        const subCredits =
                          Math.round(
                            sub.courses.reduce((acc, c) => acc + c.credits, 0) *
                              10
                          ) / 10;
                        const subTchp =
                          Math.round(
                            sub.courses.reduce((acc, c) => acc + c.tchp, 0) * 10
                          ) / 10;
                        const subVnd = sub.courses.reduce(
                          (acc, c) => acc + c.estimatedTuitionVnd,
                          0
                        );

                        const isLargePeElectiveList =
                          sub.id === "pe-elective" &&
                          sub.courses.length > 8 &&
                          !deferredSearch.trim();

                        if (isLargePeElectiveList) {
                          const selectedPeList = sub.courses.filter((c) =>
                            selectedIds.has(getCourseKey(c))
                          );
                          const unselectedPeList = sub.courses.filter(
                            (c) => !selectedIds.has(getCourseKey(c))
                          );
                          return (
                            <div key={`${group.id}-${sub.id}`}>
                              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/60 px-4 py-2.5 text-xs sm:px-5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                    Tự chọn GDTC
                                  </span>
                                  <span className="font-bold text-emerald-950">
                                    {sub.title}
                                  </span>
                                </div>
                                <span className="font-mono text-[11px] font-semibold text-emerald-800 tabular-nums">
                                  Đang chọn {quotaStatus.peSelected}/
                                  {quotaStatus.peTarget} HP GDTC (1,5 TCHP/môn)
                                </span>
                              </div>

                              {selectedPeList.length > 0 && (
                                <CourseGroupTable
                                  groupId={`${group.id}-${sub.id}-sel`}
                                  groupTitle={`${group.title} - ${sub.title} (Đang chọn)`}
                                  courses={selectedPeList}
                                  selectedIds={selectedIds}
                                  toggleCourse={toggleCourse}
                                  curriculum={curriculum}
                                  isDualRateProgram={isDualRateProgram}
                                  showSemesterBadge={isBlockMode}
                                  moduleByCourseKey={moduleByCourseKey}
                                  softSkillPoolKeys={softSkillPoolKeys}
                                  showModuleBadge={!isBlockMode}
                                  onOpenDetail={openCourseDetail}
                                />
                              )}

                              {unselectedPeList.length > 0 && (
                                <details className="group/pe border-t border-slate-100 bg-slate-50/40">
                                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100/80 hover:text-[#c8102e] sm:px-5">
                                    <span className="inline-flex items-center gap-1.5">
                                      <ChevronDown
                                        aria-hidden="true"
                                        className="h-3.5 w-3.5 -rotate-90 text-slate-500 transition-transform group-open/pe:rotate-0"
                                      />
                                      <span>
                                        Mở rộng thêm {unselectedPeList.length}{" "}
                                        môn Thể dục tự chọn khác (Bóng chuyền,
                                        Bóng đá, Cầu lông, Bóng bàn, Võ, Gym...)
                                        để đổi môn
                                      </span>
                                    </span>
                                    <span className="shrink-0 font-mono text-[11px] text-slate-500">
                                      1,5 TCHP/HP
                                    </span>
                                  </summary>
                                  <CourseGroupTable
                                    groupId={`${group.id}-${sub.id}-rest`}
                                    groupTitle={`${group.title} - ${sub.title} (Khác)`}
                                    courses={unselectedPeList}
                                    selectedIds={selectedIds}
                                    toggleCourse={toggleCourse}
                                    curriculum={curriculum}
                                    isDualRateProgram={isDualRateProgram}
                                    showSemesterBadge={isBlockMode}
                                    moduleByCourseKey={moduleByCourseKey}
                                    softSkillPoolKeys={softSkillPoolKeys}
                                    showModuleBadge={!isBlockMode}
                                    onOpenDetail={openCourseDetail}
                                  />
                                </details>
                              )}
                            </div>
                          );
                        }

                        if (sub.kind === "module") {
                          const theme = getModuleTheme(sub.colorIndex);
                          return (
                            <div
                              key={`${group.id}-${sub.id}`}
                              className={theme.borderLeft}
                            >
                              <div
                                className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs sm:px-5 ${theme.headerBg}`}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  {sub.shortTag && (
                                    <span
                                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${theme.pillSolid}`}
                                    >
                                      {sub.shortTag}
                                    </span>
                                  )}
                                  <span className="font-bold">{sub.title}</span>
                                  {subSelectedCount > 0 && (
                                    <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200 tabular-nums">
                                      Đã chọn {subSelectedCount}/
                                      {sub.courses.length} HP
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] font-semibold opacity-90 tabular-nums">
                                    {sub.courses.length} HP · {subCredits} TC ·{" "}
                                    {subTchp} TCHP
                                    {curriculum.tuition.billingMode ===
                                      "tchp" &&
                                      subVnd > 0 &&
                                      ` · ${formatVnd(subVnd)}`}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      allSubSelected
                                        ? deselectGroup(sub.courses)
                                        : selectGroup(sub.courses)
                                    }
                                    aria-label={
                                      allSubSelected
                                        ? `Bỏ chọn cả ${sub.title}`
                                        : `Chọn cả ${sub.title}`
                                    }
                                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                      allSubSelected
                                        ? theme.btnSelected
                                        : theme.btnSelect
                                    }`}
                                  >
                                    {allSubSelected
                                      ? "✓ Bỏ cả mô-đun"
                                      : "+ Chọn cả mô-đun"}
                                  </button>
                                </div>
                              </div>
                              <CourseGroupTable
                                groupId={`${group.id}-${sub.id}`}
                                groupTitle={`${group.title} - ${sub.title}`}
                                courses={sub.courses}
                                selectedIds={selectedIds}
                                toggleCourse={toggleCourse}
                                curriculum={curriculum}
                                isDualRateProgram={isDualRateProgram}
                                showSemesterBadge={isBlockMode}
                                moduleByCourseKey={moduleByCourseKey}
                                softSkillPoolKeys={softSkillPoolKeys}
                                showModuleBadge={false}
                                onOpenDetail={openCourseDetail}
                              />
                            </div>
                          );
                        }

                        if (sub.kind === "soft_skills") {
                          return (
                            <div
                              key={`${group.id}-${sub.id}`}
                              className="border-l-4 border-l-teal-500"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 bg-teal-50/80 px-4 py-2.5 text-xs text-teal-950 sm:px-5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 rounded-md bg-teal-600 px-2 py-0.5 text-[11px] font-bold text-white">
                                    <Sparkles
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Kỹ năng mềm
                                  </span>
                                  <span className="font-bold">{sub.title}</span>
                                </div>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                                    quotaStatus.softSkillSelected >=
                                    quotaStatus.softSkillTarget
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-amber-100 text-amber-900"
                                  }`}
                                >
                                  Đang chọn {quotaStatus.softSkillSelected}/
                                  {quotaStatus.softSkillTarget} HP bắt buộc
                                </span>
                              </div>
                              <div className="border-b border-teal-100 bg-teal-50/35 px-4 py-2 text-[11px] text-teal-900 sm:px-5">
                                Lưu ý cho học sinh chưa học HUST: dù danh sách
                                ghi &ldquo;Tự chọn&rdquo;, sinh viên{" "}
                                <strong>
                                  bắt buộc học đủ 3 môn (6 TC) Kỹ năng mềm
                                </strong>{" "}
                                để tốt nghiệp. Hệ thống đã tick sẵn 3 môn phổ
                                biến nhất, bạn có thể đổi sang môn khác trong
                                danh sách.
                              </div>
                              <CourseGroupTable
                                groupId={`${group.id}-${sub.id}`}
                                groupTitle={`${group.title} - ${sub.title}`}
                                courses={sub.courses}
                                selectedIds={selectedIds}
                                toggleCourse={toggleCourse}
                                curriculum={curriculum}
                                isDualRateProgram={isDualRateProgram}
                                showSemesterBadge={isBlockMode}
                                moduleByCourseKey={moduleByCourseKey}
                                softSkillPoolKeys={softSkillPoolKeys}
                                showModuleBadge={false}
                                onOpenDetail={openCourseDetail}
                              />
                            </div>
                          );
                        }

                        return (
                          <div key={`${group.id}-${sub.id}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/60 px-4 py-2 text-xs font-bold text-amber-900 sm:px-5">
                              <span>{sub.title}</span>
                              <span className="font-mono text-[11px] font-semibold text-amber-800 tabular-nums">
                                {sub.courses.length} HP · {subCredits} TC
                              </span>
                            </div>
                            <CourseGroupTable
                              groupId={`${group.id}-${sub.id}`}
                              groupTitle={`${group.title} - ${sub.title}`}
                              courses={sub.courses}
                              selectedIds={selectedIds}
                              toggleCourse={toggleCourse}
                              curriculum={curriculum}
                              isDualRateProgram={isDualRateProgram}
                              showSemesterBadge={isBlockMode}
                              moduleByCourseKey={moduleByCourseKey}
                              softSkillPoolKeys={softSkillPoolKeys}
                              showModuleBadge={false}
                              onOpenDetail={openCourseDetail}
                            />
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <CourseGroupTable
                      groupId={group.id}
                      groupTitle={group.title}
                      courses={group.courses}
                      selectedIds={selectedIds}
                      toggleCourse={toggleCourse}
                      curriculum={curriculum}
                      isDualRateProgram={isDualRateProgram}
                      showSemesterBadge={isBlockMode}
                      moduleByCourseKey={moduleByCourseKey}
                      softSkillPoolKeys={softSkillPoolKeys}
                      showModuleBadge={!isBlockMode}
                      onOpenDetail={openCourseDetail}
                    />
                  )}
                </details>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Column: Sticky Live Tuition Calculator (Desktop) */}
      <aside className="lg:col-span-4">
        <div className="hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-20 lg:block">
          <CalculatorPanelContent
            curriculum={curriculum}
            calculation={calculation}
            quotaStatus={quotaStatus}
            isFullDegreeView={isFullDegreeView}
            selectionScope={selectionScope}
            selectedCoursesList={selectedCoursesList}
            studyMultiplier={studyMultiplier}
            setStudyMultiplier={setStudyMultiplier}
            includePartnerFee={includePartnerFee}
            setIncludePartnerFee={setIncludePartnerFee}
            toggleCourse={toggleCourse}
            clearAllSelected={clearAllSelected}
            loadFullDegreeDefault={loadFullDegreeDefault}
            handleCopySummary={handleCopySummary}
            copiedSummary={copiedSummary}
          />
        </div>
      </aside>

      <CourseDetailModal
        course={activeCourseDetail}
        onClose={() => setActiveCourseDetail(null)}
      />

      {/* Mobile Sticky Bottom Calculator Summary + Expandable Drawer */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden">
        {mobileDrawerOpen && (
          <div className="max-h-[72vh] overflow-y-auto border-b border-slate-200 p-4">
            <CalculatorPanelContent
              curriculum={curriculum}
              calculation={calculation}
              quotaStatus={quotaStatus}
              isFullDegreeView={isFullDegreeView}
              selectionScope={selectionScope}
              selectedCoursesList={selectedCoursesList}
              studyMultiplier={studyMultiplier}
              setStudyMultiplier={setStudyMultiplier}
              includePartnerFee={includePartnerFee}
              setIncludePartnerFee={setIncludePartnerFee}
              toggleCourse={toggleCourse}
              clearAllSelected={clearAllSelected}
              loadFullDegreeDefault={loadFullDegreeDefault}
              handleCopySummary={handleCopySummary}
              copiedSummary={copiedSummary}
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen((prev) => !prev)}
          aria-expanded={mobileDrawerOpen}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#c8102e] text-white">
              <Calculator className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-600 tabular-nums">
                Đã chọn {calculation.selectedCount} môn ·{" "}
                {calculation.totalCredits} TC ({calculation.totalTchp} TCHP)
              </p>
              <p className="text-sm font-bold text-[#c8102e] tabular-nums">
                {curriculum.tuition.billingMode === "semester_flat"
                  ? "Thu học phí trọn gói theo kỳ"
                  : formatVnd(calculation.grandTotalVnd)}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
            <span>{mobileDrawerOpen ? "Thu gọn" : "Chi tiết"}</span>
            {mobileDrawerOpen ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
        </button>
      </div>
    </div>
  );
}

function CourseGroupTable({
  groupId,
  groupTitle,
  courses,
  selectedIds,
  toggleCourse,
  curriculum,
  isDualRateProgram,
  showSemesterBadge,
  moduleByCourseKey,
  softSkillPoolKeys,
  showModuleBadge,
  onOpenDetail,
}: {
  groupId: string;
  groupTitle: string;
  courses: CurriculumCourse[];
  selectedIds: Set<string>;
  toggleCourse: (key: string) => void;
  curriculum: ProgramCurriculum;
  isDualRateProgram: boolean;
  showSemesterBadge: boolean;
  moduleByCourseKey: Map<string, CurriculumModuleInfo>;
  softSkillPoolKeys: Set<string>;
  showModuleBadge: boolean;
  onOpenDetail: (course: CurriculumCourse) => void;
}) {
  return (
    <div>
      {/* Compact Mobile Card List (< 640px) */}
      <ul
        aria-label={`Danh sách học phần ${groupTitle}`}
        className="divide-y divide-slate-100 sm:hidden"
      >
        {courses.map((course, idx) => {
          const courseKey = getCourseKey(course);
          const displayCode = course.courseId ?? "—";
          const isSelected = selectedIds.has(courseKey);
          const isMilitary = course.tchpRule === "military_education_package";
          const isGeneralRate =
            isDualRateProgram &&
            course.unitPriceVnd > 0 &&
            course.unitPriceVnd < curriculum.tuition.unitPricePerTchp2026Vnd;
          const modInfo = moduleByCourseKey.get(courseKey);
          const modTheme = modInfo
            ? getModuleTheme(modInfo.colorIndex)
            : null;
          const isSoftSkill = softSkillPoolKeys.has(courseKey);

          return (
            <li
              key={`mob-${groupId}-${courseKey}-${idx}`}
              onClick={() => toggleCourse(courseKey)}
              className={`cursor-pointer px-3 py-2.5 transition-colors ${
                isSelected ? "bg-rose-50/70" : "bg-white active:bg-slate-50"
              }`}
            >
              {/* Row 1: Checkbox + Code + Name + Info icon */}
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleCourse(courseKey)}
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`Chọn môn ${displayCode} ${course.nameVi}`}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#c8102e] accent-[#c8102e]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5 leading-snug">
                    <span className="shrink-0 font-mono text-[11px] font-bold text-[#c8102e]">
                      {displayCode}
                    </span>
                    <span className="text-[13px] font-semibold text-slate-900">
                      {course.nameVi || course.courseId}
                    </span>
                  </div>
                  {course.nameEn && course.nameEn !== course.nameVi && (
                    <p className="truncate text-[11px] text-slate-500">
                      {course.nameEn}
                    </p>
                  )}
                </div>
                {course.courseId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(course);
                    }}
                    title={`Xem thông tin chi tiết ${course.courseId}`}
                    aria-label={`Xem thông tin chi tiết học phần ${course.courseId}`}
                    className="shrink-0 rounded-md border border-slate-200 bg-white p-1 text-sky-700 active:border-[#c8102e] active:text-[#c8102e]"
                  >
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Row 2: Compact badges (incl. color-coded Module badge & Soft-Skill badge) */}
              <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-6">
                {showSemesterBadge && course.semester && (
                  <span className="rounded bg-slate-900/6 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    Kỳ {course.semester}
                  </span>
                )}
                {showModuleBadge && modInfo && modTheme && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${modTheme.badge}`}
                  >
                    {modInfo.shortTag} · {modInfo.shortTitle}
                  </span>
                )}
                {isSoftSkill ? (
                  <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 ring-1 ring-teal-200">
                    Kỹ năng mềm (Chọn 3 HP)
                  </span>
                ) : (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      course.mandatory
                        ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                        : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                    }`}
                  >
                    {course.mandatory ? "Bắt buộc" : "Tự chọn"}
                  </span>
                )}
                {isGeneralRate && (
                  <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-200">
                    ĐC {formatVnd(course.unitPriceVnd)}
                  </span>
                )}
                {isMilitary && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    QP-AN trọn gói
                  </span>
                )}
                {course.examWeight !== null && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums">
                    CK {Math.round(course.examWeight * 100)}%
                  </span>
                )}
              </div>

              {/* Row 3: Credits / TCHP / Tuition */}
              <div className="mt-1.5 flex items-center justify-between gap-2 pl-6 text-[11px] tabular-nums">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-800">
                    {course.credits} TC
                  </span>
                  {course.creditInfo && (
                    <span className="font-mono text-[10px] text-slate-500">
                      {course.creditInfo}
                    </span>
                  )}
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      course.tchp > course.credits
                        ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {course.tchp} TCHP
                  </span>
                </div>

                <div
                  className="shrink-0 font-bold text-slate-900"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isMilitary ? (
                    <span className="text-[11px] font-normal text-slate-500">
                      Trọn gói
                    </span>
                  ) : curriculum.tuition.billingMode === "semester_flat" ? (
                    <span className="text-[11px] font-normal text-slate-500">
                      Theo kỳ
                    </span>
                  ) : (
                    <TuitionFormulaTooltip
                      align="right"
                      payload={{
                        kind: "course",
                        course,
                        majorUnitPriceVnd:
                          curriculum.tuition.unitPricePerTchp2026Vnd,
                      }}
                    >
                      <span className="text-[12px] text-[#c8102e] underline decoration-rose-200 decoration-dotted underline-offset-2">
                        {formatVnd(course.estimatedTuitionVnd)}
                      </span>
                    </TuitionFormulaTooltip>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Desktop Table (>= 640px) */}
      <div
        tabIndex={0}
        role="region"
        aria-label={`Danh sách học phần ${groupTitle}`}
        className="hust-table-wrapper hidden sm:block"
      >
        <table className="hust-table text-left text-xs sm:text-sm">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th
                scope="col"
                className="w-10 border-b border-slate-200 px-3 py-2.5 text-center"
              >
                Chọn
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Mã HP
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Tên học phần
              </th>
              <th
                scope="col"
                className="border-b border-slate-200 px-3 py-2.5 text-right"
              >
                TCHT (Phân bổ)
              </th>
              <th
                scope="col"
                className="border-b border-slate-200 px-3 py-2.5 text-right"
              >
                TCHP
              </th>
              <th
                scope="col"
                className="border-b border-slate-200 px-3 py-2.5 text-right"
              >
                Học phí dự kiến
              </th>
              <th
                scope="col"
                className="border-b border-slate-200 px-3 py-2.5 text-center"
              >
                Đề cương
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {courses.map((course, idx) => {
              const courseKey = getCourseKey(course);
              const displayCode = course.courseId ?? "—";
              const isSelected = selectedIds.has(courseKey);
              const breakdown = parseCreditBreakdown(course.creditInfo);
              const isMilitary =
                course.tchpRule === "military_education_package";
              const isGeneralRate =
                isDualRateProgram &&
                course.unitPriceVnd > 0 &&
                course.unitPriceVnd < curriculum.tuition.unitPricePerTchp2026Vnd;
              const modInfo = moduleByCourseKey.get(courseKey);
              const modTheme = modInfo
                ? getModuleTheme(modInfo.colorIndex)
                : null;
              const isSoftSkill = softSkillPoolKeys.has(courseKey);

              return (
                <tr
                  key={`${groupId}-${courseKey}-${idx}`}
                  onClick={() => toggleCourse(courseKey)}
                  className={`cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-rose-50/60 hover:bg-rose-50"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <td
                    data-label="Tính học phí"
                    className="px-3 py-3 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleCourse(courseKey)}
                      aria-label={`Chọn môn ${displayCode} ${course.nameVi}`}
                      className="h-4 w-4 rounded border-slate-300 text-[#c8102e] accent-[#c8102e]"
                    />
                  </td>
                  <td
                    data-label="Mã học phần"
                    className="whitespace-nowrap px-3 py-3 font-mono text-xs font-bold text-[#c8102e]"
                    onClick={(e) => {
                      if (!course.courseId) return;
                      e.stopPropagation();
                      onOpenDetail(course);
                    }}
                  >
                    {course.courseId ? (
                      <button
                        type="button"
                        title={`Xem thông tin chi tiết ${course.courseId}`}
                        className="cursor-pointer font-mono font-bold text-[#c8102e] underline decoration-rose-200 decoration-dotted underline-offset-4 hover:decoration-[#c8102e]"
                      >
                        {displayCode}
                      </button>
                    ) : (
                      displayCode
                    )}
                  </td>
                  <td data-label="Tên học phần" className="px-3 py-3">
                    <div className="font-semibold text-slate-900">
                      {course.nameVi || course.courseId}
                    </div>
                    {course.nameEn && course.nameEn !== course.nameVi && (
                      <div className="text-xs text-slate-500">
                        {course.nameEn}
                      </div>
                    )}
                    <div className="mt-1 flex flex-wrap gap-1">
                      {showSemesterBadge && course.semester && (
                        <span className="rounded bg-slate-900/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                          Kỳ {course.semester}
                        </span>
                      )}
                      {showModuleBadge && modInfo && modTheme && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${modTheme.badge}`}
                        >
                          {modInfo.shortTag} · {modInfo.shortTitle}
                        </span>
                      )}
                      {isSoftSkill ? (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 ring-1 ring-teal-200">
                          Kỹ năng mềm · Bắt buộc chọn 3 HP
                        </span>
                      ) : (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            course.mandatory
                              ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                              : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                          }`}
                        >
                          {course.mandatory ? "Bắt buộc" : "Tự chọn"}
                        </span>
                      )}
                      {isGeneralRate && (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-200">
                          Định mức ĐC {formatVnd(course.unitPriceVnd)}
                        </span>
                      )}
                      {isMilitary && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          Thu trọn gói QP-AN riêng
                        </span>
                      )}
                      {course.examWeight !== null && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums">
                          Thi CK {Math.round(course.examWeight * 100)}%
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    data-label="TCHT (LT-BT-TN-TH)"
                    className="whitespace-nowrap px-3 py-3 text-right tabular-nums"
                  >
                    <div className="font-semibold text-slate-800">
                      {course.credits} TC
                    </div>
                    {course.creditInfo && (
                      <div
                        title={
                          breakdown
                            ? `Lý thuyết ${breakdown.lt}, Bài tập ${breakdown.bt}, Thí nghiệm/TH ${breakdown.tn}, Tự học ${breakdown.selfStudy}`
                            : undefined
                        }
                        className="font-mono text-[11px] text-slate-500"
                      >
                        {course.creditInfo}
                      </div>
                    )}
                  </td>
                  <td
                    data-label="Tín chỉ học phí"
                    className="whitespace-nowrap px-3 py-3 text-right tabular-nums"
                  >
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-xs font-bold ${
                        course.tchp > course.credits
                          ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {course.tchp}
                    </span>
                  </td>
                  <td
                    data-label="Học phí môn (1.0×)"
                    className="whitespace-nowrap px-3 py-3 text-right font-semibold text-slate-900 tabular-nums"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isMilitary ? (
                      <span className="text-xs font-normal text-slate-500">
                        Trọn gói
                      </span>
                    ) : curriculum.tuition.billingMode === "semester_flat" ? (
                      <span className="text-xs font-normal text-slate-500">
                        Theo kỳ
                      </span>
                    ) : (
                      <TuitionFormulaTooltip
                        align="right"
                        payload={{
                          kind: "course",
                          course,
                          majorUnitPriceVnd:
                            curriculum.tuition.unitPricePerTchp2026Vnd,
                        }}
                      >
                        <span className="underline decoration-slate-300 decoration-dotted underline-offset-4">
                          {formatVnd(course.estimatedTuitionVnd)}
                        </span>
                      </TuitionFormulaTooltip>
                    )}
                  </td>
                  <td
                    data-label="Đề cương chi tiết"
                    className="px-3 py-3 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      {course.courseId && (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(course)}
                          title={`Xem thông tin môn học ${course.courseId}`}
                          aria-label={`Xem thông tin môn học ${course.courseId}`}
                          className="inline-flex items-center justify-center rounded-lg border border-sky-200 bg-sky-50 p-1.5 text-sky-700 transition-colors hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
                        >
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {course.outlineUrl ? (
                        <a
                          href={course.outlineUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Tải đề cương ${course.courseId}`}
                          aria-label={`Mở đề cương học phần ${course.courseId}`}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition-colors hover:border-[#c8102e] hover:text-[#c8102e]"
                        >
                          <ExternalLink
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </a>
                      ) : !course.courseId ? (
                        <span className="text-xs text-slate-300">—</span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CalculatorPanelContent({
  curriculum,
  calculation,
  quotaStatus,
  isFullDegreeView,
  selectionScope,
  selectedCoursesList,
  studyMultiplier,
  setStudyMultiplier,
  includePartnerFee,
  setIncludePartnerFee,
  toggleCourse,
  clearAllSelected,
  loadFullDegreeDefault,
  handleCopySummary,
  copiedSummary,
}: {
  curriculum: ProgramCurriculum;
  calculation: ReturnType<typeof calculateSelectedTuition>;
  quotaStatus: SelectedQuotaStatus;
  isFullDegreeView: boolean;
  selectionScope: SelectionScope;
  selectedCoursesList: CurriculumCourse[];
  studyMultiplier: StudyMultiplierOption;
  setStudyMultiplier: (v: StudyMultiplierOption) => void;
  includePartnerFee: boolean;
  setIncludePartnerFee: (v: boolean) => void;
  toggleCourse: (id: string) => void;
  clearAllSelected: () => void;
  loadFullDegreeDefault: () => void;
  handleCopySummary: () => void;
  copiedSummary: boolean;
}) {
  const isFlatSemester = curriculum.tuition.billingMode === "semester_flat";
  const remainingCreditsToGrad = Math.max(
    0,
    Math.round((curriculum.totalCredits - calculation.totalCredits) * 10) / 10
  );
  const estPerYearVnd =
    isFullDegreeView && curriculum.durationYears > 0
      ? Math.round(calculation.grandTotalVnd / curriculum.durationYears)
      : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c8102e]/10 text-[#c8102e]">
            <Calculator className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {isFullDegreeView
                ? "Dự tính học phí trọn khóa"
                : "Máy tính học phí học kỳ"}
            </h2>
            <p className="text-[11px] text-slate-500">
              Định mức QĐ 12006/QĐ-ĐHBK (2026–2027)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectionScope !== "full_default" && (
            <button
              type="button"
              onClick={loadFullDegreeDefault}
              className="text-xs font-semibold text-[#9e0b22] hover:underline"
            >
              Mặc định
            </button>
          )}
          {selectedCoursesList.length > 0 && (
            <button
              type="button"
              onClick={clearAllSelected}
              className="text-xs font-semibold text-slate-500 hover:text-[#c8102e]"
            >
              Xóa hết
            </button>
          )}
        </div>
      </div>

      {isFlatSemester ? (
        <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-950">
          <p className="font-bold text-[#9e0b22]">
            Chương trình thu học phí trọn gói theo học kỳ
          </p>
          <p>
            Chương trình <strong>{curriculum.programCode}</strong> thu{" "}
            <strong>
              {formatVnd(curriculum.tuition.semesterMinVnd)} –{" "}
              {formatVnd(curriculum.tuition.semesterMaxVnd)}/học kỳ
            </strong>{" "}
            (3 kỳ/năm) thay vì nhân trực tiếp theo từng TCHP. Các môn bạn tick
            bên trái giúp ước lượng khối lượng tín chỉ dự kiến:
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1 tabular-nums">
            <div className="rounded-lg bg-white p-2 ring-1 ring-rose-200">
              <span className="text-[11px] text-slate-500">Số môn chọn</span>
              <p className="text-base font-bold text-slate-900">
                {calculation.selectedCount} HP
              </p>
            </div>
            <div className="rounded-lg bg-white p-2 ring-1 ring-rose-200">
              <span className="text-[11px] text-slate-500">Tổng Tín chỉ</span>
              <p className="text-base font-bold text-slate-900">
                {calculation.totalCredits} TC
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Grand Total Highlight */}
          <div className="rounded-2xl bg-gradient-to-br from-[#8c0b20] to-[#c8102e] p-4 text-white">
            <span className="text-[11px] font-medium text-rose-100">
              Tổng học phí dự kiến ({calculation.selectedCount} học phần)
            </span>
            <p className="mt-1 tabular-nums text-2xl font-bold tracking-tight">
              {formatVnd(calculation.grandTotalVnd)}
            </p>
            {estPerYearVnd > 0 && (
              <p className="mt-0.5 text-[11px] text-rose-100/95 tabular-nums">
                ≈ <strong>{formatVnd(estPerYearVnd)}/năm</strong> (chia đều{" "}
                {curriculum.durationYears} năm)
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/15 pt-2.5 text-xs tabular-nums">
              <div>
                <span className="text-rose-100/90">Tín chỉ học tập:</span>
                <p className="font-bold">
                  {calculation.totalCredits}
                  {isFullDegreeView ? ` / ${curriculum.totalCredits}` : ""} TCHT
                </p>
              </div>
              <div>
                <span className="text-rose-100/90">Tín chỉ học phí:</span>
                <p className="font-bold">{calculation.totalTchp} TCHP</p>
              </div>
            </div>
          </div>

          {/* Live Quota Status Pills (Mandatory + 5 PE + 3 Soft Skills) */}
          {isFullDegreeView && (
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-[11px]">
              <p className="font-semibold text-slate-700">
                Thành phần bắt buộc đang tính:
              </p>
              <div className="flex flex-wrap gap-1.5 tabular-nums">
                <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-slate-800 ring-1 ring-slate-200">
                  Bắt buộc: {quotaStatus.mandatoryCoreSelected} HP
                </span>
                {quotaStatus.peTarget > 0 && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      quotaStatus.peSelected >= quotaStatus.peTarget
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    Thể dục: {quotaStatus.peSelected}/{quotaStatus.peTarget} HP
                  </span>
                )}
                {quotaStatus.softSkillTarget > 0 && (
                  <span
                    className={`rounded-md px-2 py-0.5 font-semibold ${
                      quotaStatus.softSkillSelected >=
                      quotaStatus.softSkillTarget
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    KN mềm: {quotaStatus.softSkillSelected}/
                    {quotaStatus.softSkillTarget} HP
                  </span>
                )}
                {quotaStatus.otherElectiveSelected > 0 && (
                  <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
                    Mô-đun/TC: {quotaStatus.otherElectiveSelected} HP
                  </span>
                )}
              </div>
              {remainingCreditsToGrad > 0 && (
                <p className="pt-0.5 text-slate-600 tabular-nums">
                  Còn thiếu khoảng{" "}
                  <strong className="text-slate-900">
                    {remainingCreditsToGrad} TC
                  </strong>{" "}
                  tự chọn / Mô-đun chuyên ngành để đủ{" "}
                  <strong>{curriculum.totalCredits} TC</strong> tốt nghiệp.
                </p>
              )}
            </div>
          )}

          {/* Single-semester 24-TC cap warning (only in single-semester calculation mode) */}
          {selectionScope === "semester" && calculation.totalCredits > 24 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>
                Đang chọn <strong>{calculation.totalCredits} TCHT</strong> (vượt
                mức trần 24 TC thông thường/học kỳ — có thể do học kỳ này liệt
                kê nhiều Mô-đun song song).
              </span>
            </div>
          )}

          {/* Study Multiplier */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Hình thức học / Hệ số lớp học:
            </label>
            <div className="space-y-1.5">
              {STUDY_MODES.map((mode) => (
                <label
                  key={mode.value}
                  className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
                    studyMultiplier === mode.value
                      ? "border-[#c8102e] bg-rose-50/60"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="studyMultiplier"
                    checked={studyMultiplier === mode.value}
                    onChange={() => setStudyMultiplier(mode.value)}
                    className="mt-0.5 accent-[#c8102e]"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">
                      {mode.label}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {mode.desc}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Partner Fee Toggle (FL2 / IPE) */}
          {curriculum.tuition.partnerFeePerYearVnd > 0 && (
            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-purple-200 bg-purple-50/60 p-3 text-xs">
              <input
                type="checkbox"
                checked={includePartnerFee}
                onChange={(e) => setIncludePartnerFee(e.target.checked)}
                className="mt-0.5 accent-purple-700"
              />
              <div>
                <div className="font-semibold text-purple-950">
                  Cộng phí đối tác{" "}
                  {formatVnd(curriculum.tuition.partnerFeePerYearVnd / 2)}/kỳ
                </div>
                <div className="text-[11px] text-purple-800">
                  Phí ghi danh &amp; KĐCL ĐH Plymouth Marjon (14 triệu/năm,
                  K69–K71)
                </div>
              </div>
            </label>
          )}
        </>
      )}

      {/* Selected Courses List */}
      <div className="space-y-2 border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1 font-semibold text-slate-700">
            <BookOpen className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Môn đã chọn ({selectedCoursesList.length})</span>
          </span>
          {selectedCoursesList.length > 0 && !isFlatSemester && (
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              {copiedSummary ? (
                <>
                  <Check
                    className="h-3 w-3 text-emerald-600"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700">Đã sao chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  <span>Sao chép</span>
                </>
              )}
            </button>
          )}
        </div>

        {selectedCoursesList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Chưa chọn học phần nào. Tick vào bảng bên trái hoặc nhấn
            &ldquo;Mặc định trọn khóa&rdquo; để bắt đầu tính.
          </p>
        ) : (
          <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {selectedCoursesList.map((course) => {
              const courseKey = getCourseKey(course);
              const displayCode = course.courseId ?? "HP";
              return (
                <li
                  key={courseKey}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-[#c8102e]">
                        {displayCode}
                      </span>
                      <span className="truncate font-medium text-slate-800">
                        {course.nameVi}
                      </span>
                    </div>
                    <div className="tabular-nums text-[11px] text-slate-500">
                      {course.credits} TC · {course.tchp} TCHP
                      {!isFlatSemester &&
                        course.tchpRule !== "military_education_package" &&
                        ` · ${formatVnd(course.estimatedTuitionVnd * studyMultiplier)}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleCourse(courseKey)}
                    aria-label={`Bỏ chọn ${displayCode} ${course.nameVi}`}
                    className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-[#c8102e]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
