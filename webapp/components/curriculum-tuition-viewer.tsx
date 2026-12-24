"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Calculator,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Info,
  Layers,
  ListChecks,
  Search,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  calculateSelectedTuition,
  getCourseKey,
  groupCurriculumCourses,
  parseCreditBreakdown,
  type CourseGroup,
  type CourseSubGroup,
  type StudyMultiplierOption,
} from "@/lib/calculators/tuition";
import { CourseDetailModal, type CourseModalBasicInfo } from "@/components/course-detail-modal";
import { TuitionFormulaTooltip } from "@/components/tuition-formula-tooltip";
import { formatVnd, normalizeVietnameseSearch } from "@/lib/formatters";
import type { CurriculumCourse, ProgramCurriculum } from "@/types/hust";

interface CurriculumTuitionViewerProps {
  curriculum: ProgramCurriculum;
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
  const { hasSemesterPlan, semesterGroups, knowledgeBlockGroups } = useMemo(
    () => groupCurriculumCourses(curriculum),
    [curriculum]
  );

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

  const defaultSelectedIds = useMemo(() => {
    if (hasSemesterPlan && semesterGroups[0]) {
      return new Set(semesterGroups[0].courses.map((c) => getCourseKey(c)));
    }
    // Pre-select ~17 credits from non-MIL courses for quick exploration
    const initial = new Set<string>();
    let creditsAcc = 0;
    for (const c of uniqueCourses) {
      if (c.tchpRule === "military_education_package") continue;
      if (creditsAcc + c.credits > 18 && initial.size >= 4) break;
      initial.add(getCourseKey(c));
      creditsAcc += c.credits;
    }
    return initial;
  }, [hasSemesterPlan, semesterGroups, uniqueCourses]);

  const [groupingMode, setGroupingMode] = useState<"semester" | "block">(
    hasSemesterPlan ? "semester" : "block"
  );
  const [courseSearch, setCourseSearch] = useState("");
  const [rateFilter, setRateFilter] = useState<"all" | "general" | "major">(
    "all"
  );
  const [selectedIds, setSelectedIds] =
    useState<Set<string>>(defaultSelectedIds);
  const [studyMultiplier, setStudyMultiplier] =
    useState<StudyMultiplierOption>(1);
  const [includePartnerFee, setIncludePartnerFee] = useState<boolean>(
    curriculum.tuition.partnerFeePerYearVnd > 0
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [activeCourseDetail, setActiveCourseDetail] = useState<CourseModalBasicInfo | null>(null);

  const deferredSearch = useDeferredValue(courseSearch);

  const isDualRateProgram =
    curriculum.tuition.billingMode === "tchp" &&
    curriculum.tuition.generalEdUnitPricePerTchp2026Vnd > 0 &&
    curriculum.tuition.generalEdUnitPricePerTchp2026Vnd !==
      curriculum.tuition.unitPricePerTchp2026Vnd;

  const activeRawGroups =
    groupingMode === "semester" ? semesterGroups : knowledgeBlockGroups;

  const filteredGroups = useMemo<CourseGroup[]>(() => {
    const q = normalizeVietnameseSearch(deferredSearch);

    return activeRawGroups
      .map((group) => {
        const filteredCourses = group.courses.filter((course) => {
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
          const haystack = normalizeVietnameseSearch(
            `${course.courseId ?? ""} ${course.nameVi} ${course.nameEn} ${course.block}`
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
          filteredCourses.map((c) => `${getCourseKey(c)}|${c.semester ?? ""}|${c.subBlock ?? ""}`)
        );
        const filteredSubGroups = group.subGroups
          ?.map((sg) => ({
            ...sg,
            courses: sg.courses.filter((c) =>
              filteredKeySet.has(`${getCourseKey(c)}|${c.semester ?? ""}|${c.subBlock ?? ""}`)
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

  const selectedCoursesList = useMemo(
    () => uniqueCourses.filter((c) => selectedIds.has(getCourseKey(c))),
    [uniqueCourses, selectedIds]
  );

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

  function selectGroup(courses: CurriculumCourse[]) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of courses) {
        next.add(getCourseKey(c));
      }
      return next;
    });
  }

  function deselectGroup(courses: CurriculumCourse[]) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of courses) {
        next.delete(getCourseKey(c));
      }
      return next;
    });
  }

  function loadExactGroup(courses: CurriculumCourse[]) {
    setSelectedIds(new Set(courses.map((c) => getCourseKey(c))));
  }

  function loadFullDegreeMandatory() {
    const mandatoryKeys = uniqueCourses
      .filter((c) => c.mandatory && c.tchpRule !== "military_education_package")
      .map((c) => getCourseKey(c));
    setSelectedIds(
      new Set(
        mandatoryKeys.length > 0
          ? mandatoryKeys
          : uniqueCourses
              .filter((c) => c.tchpRule !== "military_education_package")
              .map((c) => getCourseKey(c))
      )
    );
  }

  function clearAllSelected() {
    setSelectedIds(new Set());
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
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Tìm mã học phần (MI1111, IT3010...) hoặc tên môn..."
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
                  <X className="h-3.5 w-3.5" />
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  groupingMode === "semester"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span>Theo Học kỳ</span>
              </button>
              <button
                type="button"
                onClick={() => setGroupingMode("block")}
                aria-pressed={groupingMode === "block"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  groupingMode === "block"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Theo Nhóm học phần</span>
              </button>
            </div>
          </div>

          {/* Quick Semester Presets & Dual-rate Filter */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500">
                Nạp nhanh vào máy tính:
              </span>
              {hasSemesterPlan ? (
                semesterGroups
                  .filter((g) => g.id !== "sem-unassigned")
                  .slice(0, 10)
                  .map((sem) => (
                    <button
                      key={sem.id}
                      type="button"
                      onClick={() => loadExactGroup(sem.courses)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
                    >
                      {sem.title.replace("Học kỳ ", "Kỳ ")}
                    </button>
                  ))
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(defaultSelectedIds))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
                >
                  Nạp gợi ý ~17 TC đầu
                </button>
              )}
              <button
                type="button"
                onClick={loadFullDegreeMandatory}
                className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-xs font-semibold text-[#9e0b22] transition-colors hover:bg-rose-100"
              >
                Nạp trọn khóa bắt buộc
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={clearAllSelected}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3 w-3" />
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
        </div>

        {/* Notice when listedCoursesTotalCredits > totalCredits */}
        {curriculum.listedCoursesTotalCredits > curriculum.totalCredits + 10 && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              Danh mục bên dưới liệt kê{" "}
              <strong>{curriculum.courseCount} học phần</strong> (gồm cả các học
              phần &amp; mô-đun tự chọn định hướng với tổng{" "}
              <strong className="tabular-nums">
                {curriculum.listedCoursesTotalCredits} TC
              </strong>
              ). Sinh viên chỉ cần tích lũy đủ{" "}
              <strong className="tabular-nums">
                {curriculum.totalCredits} TCHT
              </strong>{" "}
              để tốt nghiệp — hãy tick chọn đúng môn học trong kỳ để tính học
              phí chuẩn xác.
            </p>
          </div>
        )}

        {/* Course Groups using Native <details open> (Searchable via Ctrl+F) */}
        {filteredGroups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            Không có học phần nào khớp với từ khóa &ldquo;{courseSearch}&rdquo;.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredGroups.map((group) => {
              const allGroupSelected = group.courses.every((c) =>
                selectedIds.has(getCourseKey(c))
              );
              const isBlockMode = groupingMode === "block";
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

              return (
                <details
                  key={group.id}
                  open
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                >
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 bg-slate-50/90 px-4 py-3.5 transition-colors hover:bg-slate-100/80 sm:px-5">
                    <div className="flex items-start gap-2.5">
                      <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-0 -rotate-90" />
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                          {group.title}
                          {isBlockMode && targetDisplayCredits > 0 && (
                            <span className="ml-1.5 font-mono text-xs font-semibold text-slate-500">
                              ({targetDisplayCredits}TC)
                            </span>
                          )}
                        </h3>
                        {isBlockMode ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            {group.subtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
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
                    </div>
                  </summary>

                  {/* Action strip inside details panel (keeps interactive buttons outside <summary>) */}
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
                          <CheckSquare className="h-3.5 w-3.5" />
                          <span>Bỏ chọn cả nhóm</span>
                        </>
                      ) : (
                        <>
                          <Square className="h-3.5 w-3.5" />
                          <span>Chọn cả nhóm ({group.courseCount} môn)</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Render Sub-Modules when in Block mode and subGroups exist */}
                  {isBlockMode &&
                  group.subGroups &&
                  group.subGroups.length > 0 ? (
                    <div className="divide-y divide-slate-200">
                      {group.subGroups.map((sub: CourseSubGroup) => (
                        <div key={`${group.id}-${sub.title}`}>
                          <div className="flex items-center justify-between bg-amber-50/60 px-4 py-2 text-xs font-bold text-amber-900 sm:px-5">
                            <span>{sub.title}</span>
                            <span className="font-mono text-[11px] font-semibold text-amber-800">
                              {sub.courses.length} HP ·{" "}
                              {Math.round(
                                sub.courses.reduce(
                                  (acc, c) => acc + c.credits,
                                  0
                                ) * 10
                              ) / 10}{" "}
                              TC
                            </span>
                          </div>
                          <CourseGroupTable
                            groupId={`${group.id}-${sub.title}`}
                            groupTitle={`${group.title} - ${sub.title}`}
                            courses={sub.courses}
                            selectedIds={selectedIds}
                            toggleCourse={toggleCourse}
                            curriculum={curriculum}
                            isDualRateProgram={isDualRateProgram}
                            showSemesterBadge={isBlockMode}
                            onOpenDetail={openCourseDetail}
                          />
                        </div>
                      ))}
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
            selectedCoursesList={selectedCoursesList}
            studyMultiplier={studyMultiplier}
            setStudyMultiplier={setStudyMultiplier}
            includePartnerFee={includePartnerFee}
            setIncludePartnerFee={setIncludePartnerFee}
            toggleCourse={toggleCourse}
            clearAllSelected={clearAllSelected}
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
              selectedCoursesList={selectedCoursesList}
              studyMultiplier={studyMultiplier}
              setStudyMultiplier={setStudyMultiplier}
              includePartnerFee={includePartnerFee}
              setIncludePartnerFee={setIncludePartnerFee}
              toggleCourse={toggleCourse}
              clearAllSelected={clearAllSelected}
              handleCopySummary={handleCopySummary}
              copiedSummary={copiedSummary}
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen((prev) => !prev)}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#c8102e] text-white">
              <Calculator className="h-4 w-4" />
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
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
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

          return (
            <li
              key={`mob-${groupId}-${courseKey}-${idx}`}
              onClick={() => toggleCourse(courseKey)}
              className={`cursor-pointer px-3 py-2.5 transition-colors ${
                isSelected ? "bg-rose-50/70" : "bg-white active:bg-slate-50"
              }`}
            >
              {/* Row 1: Checkbox + Code + Name + Outline icon */}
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
                    <Info className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Row 2: Compact badges */}
              <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-6">
                {showSemesterBadge && course.semester && (
                  <span className="rounded bg-slate-900/6 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    Kỳ {course.semester}
                  </span>
                )}
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    course.mandatory
                      ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                      : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                  }`}
                >
                  {course.mandatory ? "Bắt buộc" : "Tự chọn"}
                </span>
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
            <th className="w-10 border-b border-slate-200 px-3 py-2.5 text-center">
              Chọn
            </th>
            <th className="border-b border-slate-200 px-3 py-2.5">Mã HP</th>
            <th className="border-b border-slate-200 px-3 py-2.5">
              Tên học phần
            </th>
            <th className="border-b border-slate-200 px-3 py-2.5 text-right">
              TCHT (Phân bổ)
            </th>
            <th className="border-b border-slate-200 px-3 py-2.5 text-right">
              TCHP
            </th>
            <th className="border-b border-slate-200 px-3 py-2.5 text-right">
              Học phí dự kiến
            </th>
            <th className="border-b border-slate-200 px-3 py-2.5 text-center">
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
            const isMilitary = course.tchpRule === "military_education_package";
            const isGeneralRate =
              isDualRateProgram &&
              course.unitPriceVnd > 0 &&
              course.unitPriceVnd < curriculum.tuition.unitPricePerTchp2026Vnd;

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
                    <div className="text-xs text-slate-500">{course.nameEn}</div>
                  )}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {showSemesterBadge && course.semester && (
                      <span className="rounded bg-slate-900/5 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        Kỳ {course.semester}
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        course.mandatory
                          ? "bg-orange-50 text-orange-700 ring-1 ring-orange-200"
                          : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                      }`}
                    >
                      {course.mandatory ? "Bắt buộc" : "Tự chọn"}
                    </span>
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
                  className="whitespace-nowrap px-3 py-3 text-right tabular-nums font-semibold text-slate-900"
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
                        <Info className="h-3.5 w-3.5" />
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
                        <ExternalLink className="h-3.5 w-3.5" />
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
  selectedCoursesList,
  studyMultiplier,
  setStudyMultiplier,
  includePartnerFee,
  setIncludePartnerFee,
  toggleCourse,
  clearAllSelected,
  handleCopySummary,
  copiedSummary,
}: {
  curriculum: ProgramCurriculum;
  calculation: ReturnType<typeof calculateSelectedTuition>;
  selectedCoursesList: CurriculumCourse[];
  studyMultiplier: StudyMultiplierOption;
  setStudyMultiplier: (v: StudyMultiplierOption) => void;
  includePartnerFee: boolean;
  setIncludePartnerFee: (v: boolean) => void;
  toggleCourse: (id: string) => void;
  clearAllSelected: () => void;
  handleCopySummary: () => void;
  copiedSummary: boolean;
}) {
  const isFlatSemester = curriculum.tuition.billingMode === "semester_flat";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#c8102e]/10 text-[#c8102e]">
            <Calculator className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Máy tính học phí học kỳ
            </h2>
            <p className="text-[11px] text-slate-500">
              Định mức QĐ 12006/QĐ-ĐHBK (2026–2027)
            </p>
          </div>
        </div>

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

      {isFlatSemester ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-950 space-y-2">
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
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/15 pt-2.5 text-xs tabular-nums">
              <div>
                <span className="text-rose-100/90">Tín chỉ học tập:</span>
                <p className="font-bold">{calculation.totalCredits} TCHT</p>
              </div>
              <div>
                <span className="text-rose-100/90">Tín chỉ học phí:</span>
                <p className="font-bold">{calculation.totalTchp} TCHP</p>
              </div>
            </div>
          </div>

          {calculation.totalCredits > 24 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Đang chọn <strong>{calculation.totalCredits} TCHT</strong> (vượt
                mức trần 24 TC thông thường/học kỳ).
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
                  Phí ghi danh &amp; KĐCL ĐH Plymouth Marjon (14 triệu/năm, K69–K71)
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
            <BookOpen className="h-3.5 w-3.5 text-slate-400" />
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
                  <Check className="h-3 w-3 text-emerald-600" />
                  <span className="text-emerald-700">Đã sao chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Sao chép</span>
                </>
              )}
            </button>
          )}
        </div>

        {selectedCoursesList.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
            Chưa chọn học phần nào. Tick vào bảng bên trái hoặc nhấn &ldquo;Nạp
            Kỳ&rdquo; để bắt đầu tính.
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
                    <X className="h-3.5 w-3.5" />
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
