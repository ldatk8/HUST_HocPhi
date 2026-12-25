"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  Filter,
  GraduationCap,
  Layers,
  List,
  Loader2,
  Palette,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { buildRoadmapData, type RoadmapUserData } from "@/lib/calculators/roadmap";
import {
  analyzeCourseClassStructure,
  detectScheduleConflicts,
  exportTimetableToIcs,
  extractCreditsFromCreditInfo,
  extractCoursesFromRoadmapStorage,
  filterAvailableClassesForCourse,
  formatDayLabel,
  formatMinutesToClock,
  formatShortDayLabel,
  getRequiredComponentsStatus,
  parseBulkCourseCodes,
  parseTimetableCsvText,
  suggestProgramGroupForTier,
  wouldClassConflict,
  type CandidateTimeSlot,
  type TimetableComponentMode,
  type TimetableShiftFilter,
} from "@/lib/calculators/timetable";
import { formatVnd, normalizeVietnameseSearch, TIER_META } from "@/lib/formatters";
import {
  COURSE_PALETTE,
  TIMETABLE_PLANS_STORAGE_KEY,
  clearUploadedDatasetCache,
  getCourseColor,
  loadUploadedDatasetFromCache,
  saveUploadedDatasetToCache,
  scanSavedRoadmapPrograms,
} from "@/components/timetable/constants";
import {
  AutoSchedulerModal,
  CustomClassModal,
} from "@/components/timetable/modals";
import { WeeklyGrid } from "@/components/timetable/weekly-grid";
import type {
  MinimalCatalogCourse,
  ProgramCurriculum,
  ProgramSummary,
  SavedTimetablePlan,
  TimetableClass,
  TimetableCourseEntry,
  TimetableDataset,
  TimetableMeta,
} from "@/types/hust";

interface TimetablePlannerProps {
  programs: ProgramSummary[];
  catalogCourses: MinimalCatalogCourse[];
  initialMeta: TimetableMeta;
  initialProgramCode?: string;
}

type WizardStep = 1 | 2 | 3 | 4;

function createEmptyPlan(name: string, termCode: string): SavedTimetablePlan {
  return {
    id: `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    termCode,
    linkedProgramCode: null,
    linkedSemester: null,
    courses: [],
    selectedClassIds: [],
    pinnedClassIds: [],
    customClasses: [],
    updatedAt: new Date().toISOString(),
  };
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function TimetablePlanner({
  programs,
  catalogCourses,
  initialMeta,
  initialProgramCode,
}: TimetablePlannerProps) {
  // Wizard Step (B1: CTĐT -> B2: Nhập mã HP -> B3: Chọn lớp trên lịch -> B4: Chốt lịch)
  const [step, setStep] = useState<WizardStep>(1);

  // Dataset state
  const [dataset, setDataset] = useState<TimetableDataset | null>(null);
  const [datasetSource, setDatasetSource] = useState<"default" | "uploaded">("default");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [loadingDataset, setLoadingDataset] = useState(true);
  const [datasetError, setDatasetError] = useState<string | null>(null);

  // Plans persisted in localStorage
  const [plans, setPlans] = useState<SavedTimetablePlan[]>([]);
  const [activePlanId, setActivePlanId] = useState<string>("");
  const [hydratedPlans, setHydratedPlans] = useState(false);

  // Step 1: CTĐT & localStorage Roadmap bridge
  const [savedRoadmaps, setSavedRoadmaps] = useState<Record<string, RoadmapUserData>>({});
  const [selectedProgramCode, setSelectedProgramCode] = useState<string>(
    initialProgramCode?.toUpperCase() || ""
  );
  const [programSearch, setProgramSearch] = useState("");
  const [loadedCurriculum, setLoadedCurriculum] = useState<ProgramCurriculum | null>(null);
  const [loadingCurriculum, setLoadingCurriculum] = useState(false);
  const [selectedRoadmapSem, setSelectedRoadmapSem] = useState<string>("");

  // Step 2: Course code entry
  const [searchText, setSearchText] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchHighlightIdx, setSearchHighlightIdx] = useState(0);

  // Step 3: Focused course on calendar + filters
  const [focusedCourseId, setFocusedCourseId] = useState<string | null>(null);
  const [programGroupFilter, setProgramGroupFilter] = useState<string>("ALL");
  const [shiftFilter, setShiftFilter] = useState<TimetableShiftFilter>("ALL");
  const [componentMode, setComponentMode] = useState<TimetableComponentMode>("auto");
  const [hideFullOrClosed, setHideFullOrClosed] = useState(true);
  const [hideConflicts, setHideConflicts] = useState(true);
  const [selectedWeek, setSelectedWeek] = useState<number | "all">("all");
  const [step4ViewMode, setStep4ViewMode] = useState<"grid" | "table">("grid");
  const [copySeparator, setCopySeparator] = useState<"newline" | "comma" | "space">("newline");

  // Modals & interactive previews
  const [hoveredClass, setHoveredClass] = useState<TimetableClass | null>(null);
  const [activeEventClass, setActiveEventClass] = useState<TimetableClass | null>(null);
  const [activeCandidateSlot, setActiveCandidateSlot] = useState<CandidateTimeSlot | null>(null);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customPrefill, setCustomPrefill] = useState<{
    courseId: string;
    courseNameVi: string;
    credits: number;
  } | null>(null);
  const [autoModalOpen, setAutoModalOpen] = useState(false);

  // Feedback
  const [copiedClassId, setCopiedClassId] = useState<string | null>(null);
  const [copiedAllCodes, setCopiedAllCodes] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone?: "ok" | "warn" | "err" } | null>(null);

  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string, tone: "ok" | "warn" | "err" = "ok") => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3000);
  }, []);

  // Load saved plans & scan roadmap localStorage on mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;

      let nextPlans: SavedTimetablePlan[] = [];
      try {
        const raw = window.localStorage.getItem(TIMETABLE_PLANS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            nextPlans = parsed as SavedTimetablePlan[];
          }
        }
      } catch {
        // ignore malformed storage
      }
      if (nextPlans.length === 0) {
        nextPlans = [createEmptyPlan("Phương án 1", initialMeta.termCode)];
      }
      const firstPlan = nextPlans[0];
      setPlans(nextPlans);
      setActivePlanId(firstPlan.id);

      const scanned = scanSavedRoadmapPrograms() as Record<string, RoadmapUserData>;
      setSavedRoadmaps(scanned);

      if (initialProgramCode) {
        setSelectedProgramCode(initialProgramCode.toUpperCase());
      } else if (firstPlan.linkedProgramCode) {
        setSelectedProgramCode(firstPlan.linkedProgramCode.toUpperCase());
      } else {
        const savedCodes = Object.keys(scanned);
        if (savedCodes.length > 0) {
          setSelectedProgramCode(savedCodes[0]);
        }
      }

      // Restore sensible starting step if user already has courses in their saved plan
      if (firstPlan.selectedClassIds.length > 0) {
        setStep(3);
        setFocusedCourseId(firstPlan.courses[0]?.courseId ?? null);
      } else if (firstPlan.courses.length > 0) {
        setStep(3);
        setFocusedCourseId(firstPlan.courses[0]?.courseId ?? null);
      } else if (initialProgramCode) {
        setStep(2);
      } else {
        setStep(1);
      }

      setHydratedPlans(true);
    });
    return () => {
      active = false;
    };
  }, [initialMeta.termCode, initialProgramCode]);

  // Persist plans to localStorage
  useEffect(() => {
    if (!hydratedPlans) return;
    try {
      window.localStorage.setItem(TIMETABLE_PLANS_STORAGE_KEY, JSON.stringify(plans));
    } catch {
      // ignore quota error
    }
  }, [hydratedPlans, plans]);

  // Load dataset: IndexedDB custom CSV first, fallback to /api/timetable
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingDataset(true);
      setDatasetError(null);
      try {
        const cached = await loadUploadedDatasetFromCache<TimetableDataset>();
        if (!cancelled && cached?.dataset?.classes?.length) {
          setDataset(cached.dataset);
          setDatasetSource("uploaded");
          setUploadedFileName(cached.fileName);
          setLoadingDataset(false);
          return;
        }
        const res = await fetch("/api/timetable");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as TimetableDataset;
        if (!cancelled) {
          setDataset(data);
          setDatasetSource("default");
          setUploadedFileName(null);
        }
      } catch (err) {
        if (!cancelled) {
          setDatasetError(
            err instanceof Error ? err.message : "Không thể tải dữ liệu TKB."
          );
        }
      } finally {
        if (!cancelled) setLoadingDataset(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch curriculum when user selects a program in B1
  useEffect(() => {
    if (!selectedProgramCode) {
      queueMicrotask(() => {
        setLoadedCurriculum(null);
        setSelectedRoadmapSem("");
      });
      return;
    }
    let cancelled = false;
    async function fetchCur() {
      setLoadingCurriculum(true);
      try {
        const res = await fetch(
          `/api/curricula/${encodeURIComponent(selectedProgramCode)}`
        );
        if (!res.ok) throw new Error("not found");
        const data = (await res.json()) as ProgramCurriculum;
        if (!cancelled) {
          setLoadedCurriculum(data);
          const localMap = savedRoadmaps[selectedProgramCode.toUpperCase()];
          const hasLearning =
            localMap && Object.values(localMap).some((e) => e?.status === 1);
          const { tiers } = buildRoadmapData(data);
          setSelectedRoadmapSem(
            hasLearning ? "learning_now" : tiers[0] ?? "Học kỳ 1"
          );
          const suggested = suggestProgramGroupForTier(data.programTier);
          setProgramGroupFilter(suggested);
        }
      } catch {
        if (!cancelled) setLoadedCurriculum(null);
      } finally {
        if (!cancelled) setLoadingCurriculum(false);
      }
    }
    fetchCur();
    return () => {
      cancelled = true;
    };
  }, [selectedProgramCode, savedRoadmaps]);

  // Close search dropdown on outside click
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null,
    [plans, activePlanId]
  );

  const updateActivePlan = useCallback(
    (updater: (plan: SavedTimetablePlan) => SavedTimetablePlan) => {
      setPlans((prev) =>
        prev.map((p) =>
          p.id === (activePlanId || prev[0]?.id)
            ? { ...updater(p), updatedAt: new Date().toISOString() }
            : p
        )
      );
    },
    [activePlanId]
  );

  // Merge dataset classes + custom classes
  const { classesByCourse, classById, courseSummaryList, allProgramTypes, weekOptions } =
    useMemo(() => {
      const byCourse: Record<string, TimetableClass[]> = {};
      const byId = new Map<string, TimetableClass>();
      const progSet = new Set<string>();
      const courseMeta = new Map<
        string,
        {
          courseId: string;
          nameVi: string;
          nameEn: string;
          creditInfo: string;
          classCount: number;
          inTimetable: boolean;
        }
      >();

      const pushClass = (cls: TimetableClass) => {
        const cid = cls.courseId.toUpperCase();
        if (!byCourse[cid]) byCourse[cid] = [];
        byCourse[cid].push(cls);
        byId.set(cls.classId, cls);
        if (cls.programGroup && !cls.isCustom) progSet.add(cls.programGroup);

        const existing = courseMeta.get(cid);
        if (existing) {
          existing.classCount += 1;
          existing.inTimetable = true;
        } else {
          courseMeta.set(cid, {
            courseId: cid,
            nameVi: cls.courseNameVi || cid,
            nameEn: cls.courseNameEn || "",
            creditInfo: cls.creditInfo || "",
            classCount: 1,
            inTimetable: !cls.isCustom,
          });
        }
      };

      for (const cls of dataset?.classes ?? []) pushClass(cls);
      for (const custom of activePlan?.customClasses ?? []) pushClass(custom);

      for (const cat of catalogCourses) {
        if (!courseMeta.has(cat.courseId)) {
          courseMeta.set(cat.courseId, {
            courseId: cat.courseId,
            nameVi: cat.nameVi || cat.courseId,
            nameEn: cat.nameEn || "",
            creditInfo: cat.creditInfo || "",
            classCount: 0,
            inTimetable: false,
          });
        }
      }

      const wr = dataset?.meta?.weekRange;
      const weeks: number[] = [];
      if (wr && wr.length === 2) {
        for (let w = wr[0]; w <= wr[1]; w += 1) weeks.push(w);
      } else {
        for (let w = 22; w <= 42; w += 1) weeks.push(w);
      }

      return {
        classesByCourse: byCourse,
        classById: byId,
        courseSummaryList: Array.from(courseMeta.values()),
        allProgramTypes: Array.from(progSet).sort(),
        weekOptions: weeks,
      };
    }, [dataset, activePlan?.customClasses, catalogCourses]);

  const catalogById = useMemo(() => {
    const map = new Map<string, MinimalCatalogCourse>();
    for (const c of catalogCourses) map.set(c.courseId, c);
    return map;
  }, [catalogCourses]);

  // Curriculum course IDs set (from B1) so B2 autocomplete & chips prioritize your CTĐT
  const curriculumCourseSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of loadedCurriculum?.courses ?? []) {
      if (c.courseId) set.add(c.courseId.toUpperCase());
    }
    return set;
  }, [loadedCurriculum]);

  // Sorted & filtered programs for B1
  const filteredPrograms = useMemo(() => {
    const q = normalizeVietnameseSearch(programSearch);
    const sorted = [...programs].sort((a, b) => {
      const hasA = Boolean(savedRoadmaps[a.programCode.toUpperCase()]);
      const hasB = Boolean(savedRoadmaps[b.programCode.toUpperCase()]);
      if (hasA !== hasB) return hasA ? -1 : 1;
      return a.programCode.localeCompare(b.programCode);
    });
    if (!q) return sorted;
    return sorted.filter((p) => {
      const hay = normalizeVietnameseSearch(
        `${p.programCode} ${p.nameVi} ${p.schoolName} ${p.aliases.join(" ")}`
      );
      return hay.includes(q);
    });
  }, [programs, savedRoadmaps, programSearch]);

  const selectedProgramSummary = useMemo(
    () =>
      programs.find(
        (p) =>
          p.programCode.toUpperCase() ===
          (selectedProgramCode || activePlan?.linkedProgramCode || "").toUpperCase()
      ) ?? null,
    [programs, selectedProgramCode, activePlan?.linkedProgramCode]
  );

  // Semester quick-pick options for B2 (from selected CTĐT / saved roadmap)
  const roadmapSemOptions = useMemo(() => {
    if (!loadedCurriculum) return [];
    const userMap = savedRoadmaps[loadedCurriculum.programCode.toUpperCase()] ?? null;
    const { tiers } = buildRoadmapData(loadedCurriculum);

    const opts: Array<{
      value: string;
      label: string;
      courses: ReturnType<typeof extractCoursesFromRoadmapStorage>["courses"];
    }> = [];

    if (userMap) {
      const learning = extractCoursesFromRoadmapStorage(
        loadedCurriculum,
        userMap,
        "learning_now"
      );
      if (learning.courses.length > 0) {
        opts.push({
          value: "learning_now",
          label: "Đang học (Lộ trình)",
          courses: learning.courses,
        });
      }
    }

    for (const t of tiers) {
      const extracted = extractCoursesFromRoadmapStorage(loadedCurriculum, userMap, t);
      if (extracted.courses.length === 0 && (t === "Kỳ Hè" || t === "Chưa xếp kỳ")) {
        continue;
      }
      if (extracted.courses.length > 0) {
        opts.push({ value: t, label: t, courses: extracted.courses });
      }
    }
    return opts;
  }, [loadedCurriculum, savedRoadmaps]);

  const activeRoadmapSemCourses = useMemo(() => {
    const found = roadmapSemOptions.find((o) => o.value === selectedRoadmapSem);
    return found?.courses ?? roadmapSemOptions[0]?.courses ?? [];
  }, [roadmapSemOptions, selectedRoadmapSem]);

  const activeCourses = useMemo(
    () => activePlan?.courses ?? [],
    [activePlan?.courses]
  );

  const selectedClasses = useMemo(() => {
    const out: TimetableClass[] = [];
    for (const id of activePlan?.selectedClassIds ?? []) {
      const cls = classById.get(id);
      if (cls) out.push(cls);
    }
    return out;
  }, [activePlan?.selectedClassIds, classById]);

  const pinnedSet = useMemo(
    () => new Set(activePlan?.pinnedClassIds ?? []),
    [activePlan?.pinnedClassIds]
  );

  const colorIndexByCourse = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of activeCourses) map[c.courseId] = c.colorIndex;
    return map;
  }, [activeCourses]);

  const conflicts = useMemo(
    () => detectScheduleConflicts(selectedClasses),
    [selectedClasses]
  );

  // Per-course completion status
  const courseStatusMap = useMemo(() => {
    const map = new Map<
      string,
      ReturnType<typeof getRequiredComponentsStatus>
    >();
    for (const c of activeCourses) {
      const all = classesByCourse[c.courseId] ?? [];
      const sel = selectedClasses.filter((cls) => cls.courseId === c.courseId);
      map.set(c.courseId, getRequiredComponentsStatus(c.courseId, sel, all));
    }
    return map;
  }, [activeCourses, classesByCourse, selectedClasses]);

  const completedCoursesCount = useMemo(() => {
    let n = 0;
    for (const c of activeCourses) {
      if (courseStatusMap.get(c.courseId)?.status === "complete") n += 1;
    }
    return n;
  }, [activeCourses, courseStatusMap]);

  // Effective focused course in Step 3
  const effectiveFocusedCourseId = useMemo(() => {
    if (
      focusedCourseId &&
      activeCourses.some((c) => c.courseId === focusedCourseId)
    ) {
      return focusedCourseId;
    }
    const firstIncomplete = activeCourses.find(
      (c) => courseStatusMap.get(c.courseId)?.status !== "complete"
    );
    return firstIncomplete?.courseId ?? activeCourses[0]?.courseId ?? null;
  }, [focusedCourseId, activeCourses, courseStatusMap]);

  const focusedCourse = useMemo(
    () =>
      activeCourses.find((c) => c.courseId === effectiveFocusedCourseId) ?? null,
    [activeCourses, effectiveFocusedCourseId]
  );

  // Available classes to overlay on the weekly grid for the focused course (Step 3)
  const focusedAvailable = useMemo(() => {
    if (!effectiveFocusedCourseId) return null;
    const all = classesByCourse[effectiveFocusedCourseId] ?? [];
    return filterAvailableClassesForCourse(
      effectiveFocusedCourseId,
      all,
      selectedClasses,
      {
        programGroupFilter,
        hideFullOrClosed,
        hideConflicts,
        shiftFilter,
        componentMode,
      }
    );
  }, [
    effectiveFocusedCourseId,
    classesByCourse,
    selectedClasses,
    programGroupFilter,
    hideFullOrClosed,
    hideConflicts,
    shiftFilter,
    componentMode,
  ]);

  const focusedCourseStructure = useMemo(() => {
    if (!effectiveFocusedCourseId) return null;
    return analyzeCourseClassStructure(
      classesByCourse[effectiveFocusedCourseId] ?? []
    );
  }, [effectiveFocusedCourseId, classesByCourse]);

  // Summary metrics
  const summaryStats = useMemo(() => {
    let totalCredits = 0;
    let totalTchp = 0;
    const daysSet = new Set<number>();
    const unscheduled: TimetableClass[] = [];

    for (const c of activeCourses) {
      const cr =
        typeof c.credits === "number" && c.credits > 0
          ? c.credits
          : extractCreditsFromCreditInfo(c.creditInfo || "") ||
            catalogById.get(c.courseId)?.credits ||
            0;
      totalCredits += cr;
      const tchp =
        typeof c.tchp === "number" && c.tchp > 0
          ? c.tchp
          : catalogById.get(c.courseId)?.tchpStandard || cr;
      totalTchp += tchp;
    }

    for (const cls of selectedClasses) {
      if (cls.sessions.length === 0) unscheduled.push(cls);
      else for (const s of cls.sessions) daysSet.add(s.dayOfWeek);
    }

    const estTuition =
      selectedProgramSummary && selectedProgramSummary.tuition.billingMode === "tchp"
        ? Math.round(totalTchp * selectedProgramSummary.tuition.unitPricePerTchp2026Vnd)
        : null;

    return {
      totalCredits: Math.round(totalCredits * 10) / 10,
      totalTchp: Math.round(totalTchp * 10) / 10,
      activeDays: Array.from(daysSet).sort((a, b) => a - b),
      unscheduled,
      estTuition,
    };
  }, [activeCourses, selectedClasses, catalogById, selectedProgramSummary]);

  // Autocomplete search suggestions (prioritize courses inside the user's selected CTĐT!)
  const searchSuggestions = useMemo(() => {
    const q = normalizeVietnameseSearch(searchText);
    if (!q) return [];
    const addedSet = new Set(activeCourses.map((c) => c.courseId));

    const scored: Array<{
      item: (typeof courseSummaryList)[number];
      inCurriculum: boolean;
      score: number;
    }> = [];
    for (const item of courseSummaryList) {
      const codeNorm = item.courseId.toLowerCase();
      const nameNorm = normalizeVietnameseSearch(item.nameVi);
      let score = -1;
      if (codeNorm === q) score = 100;
      else if (codeNorm.startsWith(q)) score = 80;
      else if (codeNorm.includes(q)) score = 50;
      else if (nameNorm.includes(q)) score = 30;
      if (score >= 0) {
        const inCurriculum = curriculumCourseSet.has(item.courseId);
        if (inCurriculum) score += 25;
        if (item.inTimetable) score += 10;
        if (addedSet.has(item.courseId)) score -= 5;
        scored.push({ item, inCurriculum, score });
      }
    }

    scored.sort(
      (a, b) => b.score - a.score || a.item.courseId.localeCompare(b.item.courseId)
    );
    return scored.slice(0, 10);
  }, [searchText, courseSummaryList, activeCourses, curriculumCourseSet]);

  // Actions
  const addCoursesByEntries = useCallback(
    (entries: Array<Omit<TimetableCourseEntry, "colorIndex">>, replace = false) => {
      let addedCount = 0;
      let firstAddedId: string | null = null;
      updateActivePlan((plan) => {
        const baseCourses = replace ? [] : [...plan.courses];
        const existingSet = new Set(baseCourses.map((c) => c.courseId));
        let nextColor = baseCourses.length;

        for (const e of entries) {
          const cid = e.courseId.trim().toUpperCase();
          if (!cid || existingSet.has(cid)) continue;
          existingSet.add(cid);
          const firstClass = classesByCourse[cid]?.[0];
          const cat = catalogById.get(cid);
          baseCourses.push({
            ...e,
            courseId: cid,
            nameVi: e.nameVi || firstClass?.courseNameVi || cat?.nameVi || cid,
            nameEn: e.nameEn || firstClass?.courseNameEn || cat?.nameEn || "",
            creditInfo: e.creditInfo || firstClass?.creditInfo || cat?.creditInfo || "",
            credits:
              e.credits ??
              (extractCreditsFromCreditInfo(firstClass?.creditInfo || "") ||
                cat?.credits ||
                0),
            tchp: e.tchp ?? (cat?.tchpStandard || undefined),
            colorIndex: nextColor % COURSE_PALETTE.length,
          });
          if (!firstAddedId) firstAddedId = cid;
          nextColor += 1;
          addedCount += 1;
        }

        const keptCourseSet = new Set(baseCourses.map((c) => c.courseId));
        const nextSelectedIds = replace
          ? plan.selectedClassIds.filter((id) => {
              const cls = classById.get(id);
              return cls && keptCourseSet.has(cls.courseId);
            })
          : plan.selectedClassIds;

        return {
          ...plan,
          courses: baseCourses,
          selectedClassIds: nextSelectedIds,
          pinnedClassIds: plan.pinnedClassIds.filter((id) =>
            nextSelectedIds.includes(id)
          ),
        };
      });

      if (firstAddedId) {
        setFocusedCourseId(firstAddedId);
        setComponentMode("auto");
      }
      return addedCount;
    },
    [updateActivePlan, classesByCourse, catalogById, classById]
  );

  function handleSelectProgramB1(code: string) {
    const norm = code.toUpperCase();
    setSelectedProgramCode(norm);
    updateActivePlan((plan) => ({
      ...plan,
      linkedProgramCode: norm || null,
    }));
  }

  function handleAddFromSearch(courseIdRaw?: string) {
    const raw = (courseIdRaw ?? searchText).trim();
    if (!raw) return;

    const bulkCodes = parseBulkCourseCodes(raw);
    if (bulkCodes.length > 1) {
      const added = addCoursesByEntries(
        bulkCodes.map((cid) => ({ courseId: cid, nameVi: "", source: "search" })),
        false
      );
      showToast(`Đã thêm ${added}/${bulkCodes.length} mã học phần`);
      setSearchText("");
      setSearchFocused(false);
      return;
    }

    const code = (bulkCodes[0] ?? raw).toUpperCase();
    const matched =
      courseSummaryList.find((c) => c.courseId === code) ??
      searchSuggestions[0]?.item;
    if (!matched) {
      showToast(
        `Không tìm thấy "${raw}". Bấm "+ Tự thêm môn" để nhập thủ công.`,
        "warn"
      );
      return;
    }

    const added = addCoursesByEntries(
      [
        {
          courseId: matched.courseId,
          nameVi: matched.nameVi,
          nameEn: matched.nameEn,
          creditInfo: matched.creditInfo,
          source: "search",
        },
      ],
      false
    );
    if (added > 0) {
      showToast(`Đã thêm ${matched.courseId} (${matched.classCount} lớp mở)`);
    } else {
      setFocusedCourseId(matched.courseId);
      showToast(`${matched.courseId} đã có trong danh sách`, "warn");
    }
    setSearchText("");
    setSearchFocused(false);
  }

  function handleAddSingleCurriculumCourse(c: {
    courseId: string | null;
    nameVi: string;
    nameEn: string;
    credits: number;
    creditInfo: string;
    tchp: number;
  }) {
    if (!c.courseId) return;
    const cid = c.courseId.toUpperCase();
    const added = addCoursesByEntries(
      [
        {
          courseId: cid,
          nameVi: c.nameVi,
          nameEn: c.nameEn,
          credits: c.credits,
          creditInfo: c.creditInfo,
          tchp: c.tchp,
          source: "roadmap",
        },
      ],
      false
    );
    if (added > 0) showToast(`Đã thêm ${cid}`);
  }

  function handleAddAllSemesterCourses() {
    const entries = activeRoadmapSemCourses
      .filter((c) => Boolean(c.courseId))
      .map((c) => ({
        courseId: c.courseId!.toUpperCase(),
        nameVi: c.nameVi,
        nameEn: c.nameEn,
        credits: c.credits,
        creditInfo: c.creditInfo,
        tchp: c.tchp,
        source: "roadmap" as const,
      }));
    if (entries.length === 0) return;
    const added = addCoursesByEntries(entries, false);
    showToast(`Đã thêm ${added} môn từ ${selectedRoadmapSem || "CTĐT"}`);
  }

  function removeCourse(courseId: string) {
    updateActivePlan((plan) => {
      const removedClassIds = new Set(
        plan.selectedClassIds.filter((id) => classById.get(id)?.courseId === courseId)
      );
      return {
        ...plan,
        courses: plan.courses.filter((c) => c.courseId !== courseId),
        selectedClassIds: plan.selectedClassIds.filter((id) => !removedClassIds.has(id)),
        pinnedClassIds: plan.pinnedClassIds.filter((id) => !removedClassIds.has(id)),
      };
    });
  }

  function toggleSelectClass(cls: TimetableClass) {
    const wasSelected = activePlan?.selectedClassIds.includes(cls.classId);
    updateActivePlan((plan) => {
      const isSelected = plan.selectedClassIds.includes(cls.classId);
      if (isSelected) {
        return {
          ...plan,
          selectedClassIds: plan.selectedClassIds.filter((id) => id !== cls.classId),
          pinnedClassIds: plan.pinnedClassIds.filter((id) => id !== cls.classId),
        };
      }

      const ct = cls.classType.toUpperCase().trim();
      const nextSelected = plan.selectedClassIds.filter((id) => {
        const existing = classById.get(id);
        if (!existing || existing.courseId !== cls.courseId) return true;
        const exCt = existing.classType.toUpperCase().trim();

        if (cls.companionClassId) {
          if (existing.classId === cls.companionClassId) return true;
          if (exCt === "TN") return true;
          return false;
        }
        if (ct === "TN") return exCt !== "TN";
        if (ct === "LT+BT" || ct === "LT") {
          if (exCt === "TN") return true;
          if (existing.companionClassId === cls.classId) return true;
          return false;
        }
        return existing.classId !== cls.classId;
      });

      if (
        cls.companionClassId &&
        !nextSelected.includes(cls.companionClassId) &&
        classById.has(cls.companionClassId)
      ) {
        nextSelected.push(cls.companionClassId);
      }

      nextSelected.push(cls.classId);
      return {
        ...plan,
        selectedClassIds: Array.from(new Set(nextSelected)),
      };
    });

    if (!wasSelected) {
      setComponentMode("auto");
      showToast(`Đã chọn lớp #${cls.classId} (${cls.courseId} · ${cls.classType})`);
    }
  }

  function focusNextIncompleteCourse() {
    if (activeCourses.length === 0) return;
    const curIdx = activeCourses.findIndex(
      (c) => c.courseId === effectiveFocusedCourseId
    );
    for (let offset = 1; offset <= activeCourses.length; offset += 1) {
      const cand = activeCourses[(curIdx + offset) % activeCourses.length];
      if (courseStatusMap.get(cand.courseId)?.status !== "complete") {
        setFocusedCourseId(cand.courseId);
        setComponentMode("auto");
        return;
      }
    }
    // All complete -> advance to B4!
    setStep(4);
  }

  function togglePinClass(classId: string) {
    updateActivePlan((plan) => {
      const has = plan.pinnedClassIds.includes(classId);
      return {
        ...plan,
        pinnedClassIds: has
          ? plan.pinnedClassIds.filter((id) => id !== classId)
          : [...plan.pinnedClassIds, classId],
      };
    });
  }

  function cycleCourseColor(courseId: string, colorIndex?: number) {
    updateActivePlan((plan) => ({
      ...plan,
      courses: plan.courses.map((c) =>
        c.courseId === courseId
          ? {
              ...c,
              colorIndex:
                colorIndex !== undefined
                  ? colorIndex
                  : (c.colorIndex + 1) % COURSE_PALETTE.length,
            }
          : c
      ),
    }));
  }

  function handleCustomClassSubmit(
    customCls: TimetableClass,
    entry: { courseId: string; nameVi: string; credits: number }
  ) {
    updateActivePlan((plan) => {
      const hasCourse = plan.courses.some((c) => c.courseId === entry.courseId);
      const nextCourses = hasCourse
        ? plan.courses
        : [
            ...plan.courses,
            {
              courseId: entry.courseId,
              nameVi: entry.nameVi,
              credits: entry.credits,
              creditInfo: customCls.creditInfo,
              colorIndex: plan.courses.length % COURSE_PALETTE.length,
              isCustom: true,
              source: "manual" as const,
            },
          ];
      return {
        ...plan,
        courses: nextCourses,
        customClasses: [...plan.customClasses, customCls],
        selectedClassIds: [...plan.selectedClassIds, customCls.classId],
      };
    });
    setFocusedCourseId(entry.courseId);
    showToast(`Đã thêm lớp tùy chỉnh #${customCls.classId} (${entry.courseId})`);
  }

  async function handleCopyClassId(classId: string) {
    try {
      await navigator.clipboard.writeText(classId);
      setCopiedClassId(classId);
      setTimeout(() => setCopiedClassId(null), 1500);
    } catch {
      showToast("Không thể sao chép vào clipboard", "warn");
    }
  }

  async function handleCopyAllCodes() {
    const ids = activePlan?.selectedClassIds ?? [];
    if (ids.length === 0) return;
    const sep =
      copySeparator === "newline" ? "\n" : copySeparator === "comma" ? ", " : " ";
    try {
      await navigator.clipboard.writeText(ids.join(sep));
      setCopiedAllCodes(true);
      showToast(`Đã copy ${ids.length} mã lớp ĐKHP`);
      setTimeout(() => setCopiedAllCodes(false), 1800);
    } catch {
      showToast("Trình duyệt chặn truy cập clipboard", "warn");
    }
  }

  async function handleUploadCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      const text = await file.text();
      const parsed = parseTimetableCsvText(text, file.name);
      setDataset(parsed);
      setDatasetSource("uploaded");
      setUploadedFileName(file.name);
      await saveUploadedDatasetToCache({
        fileName: file.name,
        uploadedAt: new Date().toISOString(),
        dataset: parsed,
      });
      showToast(`Đã nạp ${parsed.meta.totalClasses} lớp từ "${file.name}"`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "File CSV không đúng định dạng TKB HUST",
        "err"
      );
    }
  }

  async function handleRestoreDefaultDataset() {
    await clearUploadedDatasetCache();
    setLoadingDataset(true);
    try {
      const res = await fetch("/api/timetable");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as TimetableDataset;
      setDataset(data);
      setDatasetSource("default");
      setUploadedFileName(null);
      showToast(`Đã khôi phục TKB ${data.meta.term} mặc định`);
    } catch {
      showToast("Không thể khôi phục TKB mặc định", "err");
    } finally {
      setLoadingDataset(false);
    }
  }

  function handleExportJson() {
    if (!activePlan) return;
    const payload = {
      app: "HUST_HELPER_TIMETABLE",
      version: 1,
      exportedAt: new Date().toISOString(),
      plan: activePlan,
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `HUST_TKB_${activePlan.name.replace(/\s+/g, "_")}.json`,
      "application/json;charset=utf-8"
    );
    showToast("Đã xuất phương án TKB (.json)");
  }

  function handleImportJson(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    file.text().then((txt) => {
      try {
        const parsed = JSON.parse(txt) as { plan?: SavedTimetablePlan };
        const incoming = parsed.plan ?? (parsed as unknown as SavedTimetablePlan);
        if (!incoming || !Array.isArray(incoming.courses)) {
          throw new Error("File JSON không chứa phương án TKB hợp lệ.");
        }
        const cloned: SavedTimetablePlan = {
          ...incoming,
          id: `plan-${Date.now().toString(36)}`,
          name: incoming.name || "Phương án nhập",
          updatedAt: new Date().toISOString(),
        };
        setPlans((prev) => [...prev, cloned]);
        setActivePlanId(cloned.id);
        setStep(cloned.selectedClassIds.length > 0 ? 4 : 3);
        showToast(`Đã nhập phương án "${cloned.name}"`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Lỗi đọc file JSON", "err");
      }
    });
  }

  function handleExportCsv() {
    const header = [
      "Mã_lớp",
      "Mã_lớp_kèm",
      "Mã_HP",
      "Tên_HP",
      "Loại_lớp",
      "Thứ",
      "Thời_gian",
      "Tuần",
      "Phòng",
      "Ghi_chú",
    ];
    const rows: string[][] = [header];
    const escape = (v: string) =>
      v.includes(",") || v.includes('"') || v.includes("\n")
        ? `"${v.replace(/"/g, '""')}"`
        : v;

    for (const cls of selectedClasses) {
      if (cls.sessions.length === 0) {
        rows.push([cls.classId, cls.companionClassId ?? "", cls.courseId, cls.courseNameVi, cls.classType, "", "", "", "", cls.note]);
      } else {
        for (const s of cls.sessions) {
          rows.push([cls.classId, cls.companionClassId ?? "", cls.courseId, cls.courseNameVi, cls.classType, String(s.dayOfWeek), s.timeRange, s.weeksRaw, s.room, cls.note]);
        }
      }
    }
    const csv = "\uFEFF" + rows.map((r) => r.map(escape).join(",")).join("\n");
    downloadBlob(csv, `HUST_TKB_${activePlan?.termCode || "20262"}.csv`, "text/csv;charset=utf-8");
    showToast("Đã xuất file CSV thời khóa biểu");
  }

  function handleExportIcs() {
    if (selectedClasses.length === 0) {
      showToast("Chưa có lớp nào để xuất lịch .ics", "warn");
      return;
    }
    const ics = exportTimetableToIcs(selectedClasses);
    downloadBlob(ics, `HUST_TKB_${activePlan?.termCode || "20262"}.ics`, "text/calendar;charset=utf-8");
    showToast("Đã xuất file lịch .ics (mở bằng Google/Apple Calendar)");
  }

  function handleCreatePlan() {
    const nextIdx = plans.length + 1;
    const p = createEmptyPlan(
      `Phương án ${nextIdx}`,
      dataset?.meta.termCode ?? initialMeta.termCode
    );
    setPlans((prev) => [...prev, p]);
    setActivePlanId(p.id);
    setStep(selectedProgramCode ? 2 : 1);
    showToast(`Đã tạo "${p.name}"`);
  }

  function handleDuplicatePlan() {
    if (!activePlan) return;
    const copy: SavedTimetablePlan = {
      ...activePlan,
      id: `plan-${Date.now().toString(36)}`,
      name: `${activePlan.name} (bản sao)`,
      updatedAt: new Date().toISOString(),
    };
    setPlans((prev) => [...prev, copy]);
    setActivePlanId(copy.id);
    showToast(`Đã nhân bản sang "${copy.name}"`);
  }

  function handleDeletePlan(id: string) {
    if (plans.length <= 1) {
      updateActivePlan((p) => ({
        ...p,
        courses: [],
        selectedClassIds: [],
        pinnedClassIds: [],
        customClasses: [],
      }));
      setStep(selectedProgramCode ? 2 : 1);
      showToast("Đã xóa sạch môn trong phương án hiện tại");
      return;
    }
    const remaining = plans.filter((p) => p.id !== id);
    setPlans(remaining);
    if (activePlanId === id) setActivePlanId(remaining[0].id);
  }

  const displayMeta = dataset?.meta ?? initialMeta;
  const addedCourseSet = useMemo(
    () => new Set(activeCourses.map((c) => c.courseId)),
    [activeCourses]
  );

  const stepsMeta: Array<{
    num: WizardStep;
    short: string;
    title: string;
    badge: string;
  }> = [
    {
      num: 1,
      short: "B1",
      title: "Chọn CTĐT",
      badge: selectedProgramCode || "Tùy chọn",
    },
    {
      num: 2,
      short: "B2",
      title: "Nhập mã học phần",
      badge: `${activeCourses.length} môn`,
    },
    {
      num: 3,
      short: "B3",
      title: "Chọn lớp trên lịch",
      badge:
        activeCourses.length > 0
          ? `${completedCoursesCount}/${activeCourses.length} xong`
          : "Lưới tuần",
    },
    {
      num: 4,
      short: "B4",
      title: "Chốt lịch & Mã ĐKHP",
      badge: `${selectedClasses.length} lớp`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-4 bottom-20 z-50 flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-xl lg:bottom-5 ${
            toast.tone === "err"
              ? "bg-rose-700"
              : toast.tone === "warn"
                ? "bg-amber-600"
                : "bg-slate-900"
          }`}
        >
          {toast.tone === "err" || toast.tone === "warn" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Compact Top Utility Bar: Term Info + Saved Plans + CSV/JSON */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-2.5 py-1 text-xs font-bold text-white shadow-xs">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>TKB Kỳ {displayMeta.term}</span>
            </span>
            <span className="text-xs text-slate-600">
              {loadingDataset ? (
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c8102e]" aria-hidden="true" />
                  Đang nạp {displayMeta.totalClasses.toLocaleString("vi-VN")} lớp...
                </span>
              ) : datasetSource === "uploaded" ? (
                <>
                  CSV tùy chỉnh: <strong>{uploadedFileName}</strong> (
                  {displayMeta.totalClasses.toLocaleString("vi-VN")} lớp)
                </>
              ) : (
                <>
                  <strong className="tabular-nums">
                    {displayMeta.totalClasses.toLocaleString("vi-VN")}
                  </strong>{" "}
                  mã lớp ·{" "}
                  <strong className="tabular-nums">
                    {displayMeta.totalCourses.toLocaleString("vi-VN")}
                  </strong>{" "}
                  học phần
                </>
              )}
            </span>
            {selectedProgramCode && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-[#9e0b22] ring-1 ring-rose-200">
                <GraduationCap className="h-3 w-3" aria-hidden="true" />
                <span>CTĐT: {selectedProgramCode}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {plans.map((p) => {
              const active = p.id === activePlan?.id;
              return (
                <div
                  key={p.id}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold ${
                    active
                      ? "border-[#c8102e] bg-rose-50 text-[#c8102e]"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActivePlanId(p.id)}
                    className="max-w-[120px] truncate"
                  >
                    {p.name}
                  </button>
                  <span className="rounded bg-white/80 px-1 font-mono text-[10px] text-slate-500">
                    {p.selectedClassIds.length}
                  </span>
                  {plans.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Xóa ${p.name}`}
                      onClick={() => handleDeletePlan(p.id)}
                      className="rounded p-0.5 text-slate-400 hover:text-rose-700"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={handleCreatePlan}
              title="Tạo phương án mới để so sánh"
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600 hover:border-[#c8102e] hover:text-[#c8102e]"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>PA mới</span>
            </button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleUploadCsv}
            />
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>CSV kỳ khác</span>
            </button>
            {datasetSource === "uploaded" && (
              <button
                type="button"
                onClick={handleRestoreDefaultDataset}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Gốc</span>
              </button>
            )}
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImportJson}
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <span>Nhập JSON</span>
            </button>
          </div>
        </div>

        {datasetError && (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Lỗi tải dữ liệu TKB: {datasetError}</span>
          </div>
        )}
      </div>

      {/* 4-Step Guided Progress Navigation (B1 -> B2 -> B3 -> B4) */}
      <nav aria-label="Quy trình 4 bước xếp thời khóa biểu">
        <ol className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {stepsMeta.map((s) => {
            const isActive = step === s.num;
            const isCompleted =
              (s.num === 1 && Boolean(selectedProgramCode)) ||
              (s.num === 2 && activeCourses.length > 0) ||
              (s.num === 3 &&
                activeCourses.length > 0 &&
                completedCoursesCount === activeCourses.length) ||
              (s.num === 4 && selectedClasses.length > 0 && conflicts.length === 0);
            const isDisabled =
              (s.num === 3 || s.num === 4) && activeCourses.length === 0;

            return (
              <li key={s.num}>
                <button
                  type="button"
                  disabled={isDisabled}
                  onClick={() => setStep(s.num)}
                  aria-current={isActive ? "step" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-2xl border p-3 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] disabled:cursor-not-allowed disabled:opacity-45 ${
                    isActive
                      ? "border-[#c8102e] bg-[#c8102e] text-white shadow-sm"
                      : isCompleted
                        ? "border-emerald-200 bg-emerald-50/70 text-slate-900 hover:border-emerald-400"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-extrabold ${
                      isActive
                        ? "bg-white text-[#c8102e]"
                        : isCompleted
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {isCompleted && !isActive ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      s.short
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-xs font-bold sm:text-[13px] ${
                        isActive ? "text-white" : "text-slate-900"
                      }`}
                    >
                      {s.title}
                    </p>
                    <p
                      className={`truncate text-[11px] font-medium tabular-nums ${
                        isActive ? "text-rose-100" : "text-slate-500"
                      }`}
                    >
                      {s.badge}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* BƯỚC 1: CHỌN CHƯƠNG TRÌNH ĐÀO TẠO (CTĐT) */}
      {step === 1 && (
        <section
          aria-label="Bước 1: Chọn chương trình đào tạo"
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-[#c8102e]">
                Bước 1 / 4
              </span>
              <h2 className="mt-1 text-lg font-bold text-slate-900 sm:text-xl">
                Chọn Chương trình Đào tạo (CTĐT) của bạn
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 sm:text-sm">
                Chọn ngành giúp hệ thống tự lọc đúng <strong>hệ lớp</strong>{" "}
                (CT CHUẨN / ELITECH), ưu tiên gợi ý mã học phần thuộc ngành của
                bạn ở B2 và ước tính học phí chính xác.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
            >
              <span>Bỏ qua, tự nhập mã HP</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={programSearch}
              onChange={(e) => setProgramSearch(e.target.value)}
              placeholder="Tìm mã ngành (IT1, EE1, ME-LUH, EM1...) hoặc tên ngành học..."
              aria-label="Tìm chương trình đào tạo"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
            />
            {programSearch && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm ngành"
                onClick={() => setProgramSearch("")}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {selectedProgramSummary && (
            <div className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50/90 via-white to-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[#c8102e] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                    {selectedProgramSummary.programCode}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      TIER_META[selectedProgramSummary.programTier].badgeClass
                    }`}
                  >
                    {TIER_META[selectedProgramSummary.programTier].label}
                  </span>
                  <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                    Hệ lớp ưu tiên:{" "}
                    {suggestProgramGroupForTier(selectedProgramSummary.programTier) ===
                    "ALL"
                      ? "Tất cả hệ"
                      : suggestProgramGroupForTier(
                          selectedProgramSummary.programTier
                        )}
                  </span>
                  {savedRoadmaps[selectedProgramSummary.programCode.toUpperCase()] && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Đã có Lộ trình cá nhân
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-slate-900">
                  {selectedProgramSummary.nameVi}
                </p>
                <p className="text-xs text-slate-600">
                  {selectedProgramSummary.schoolName} ·{" "}
                  {selectedProgramSummary.totalCredits} TC ·{" "}
                  {loadingCurriculum
                    ? "Đang tải danh mục học phần..."
                    : loadedCurriculum
                      ? `Đã nạp ${loadedCurriculum.courseCount} học phần CTĐT`
                      : ""}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#c8102e] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#9e0b22]"
              >
                <span>Tiếp tục: Nhập mã HP (B2)</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="grid max-h-[420px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {filteredPrograms.map((p) => {
              const isSelected =
                selectedProgramCode.toUpperCase() === p.programCode.toUpperCase();
              const hasSaved = Boolean(savedRoadmaps[p.programCode.toUpperCase()]);
              return (
                <button
                  key={p.programCode}
                  type="button"
                  onClick={() => handleSelectProgramB1(p.programCode)}
                  aria-pressed={isSelected}
                  className={`flex flex-col justify-between gap-1.5 rounded-xl border p-3 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] ${
                    isSelected
                      ? "border-[#c8102e] bg-rose-50/70 ring-2 ring-[#c8102e]/20"
                      : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                        isSelected
                          ? "bg-[#c8102e] text-white"
                          : "bg-slate-100 text-slate-900"
                      }`}
                    >
                      {p.programCode}
                    </span>
                    <div className="flex items-center gap-1">
                      {hasSaved && (
                        <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          ★ Lộ trình
                        </span>
                      )}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {TIER_META[p.programTier].shortLabel}
                      </span>
                    </div>
                  </div>
                  <p className="line-clamp-2 text-xs font-bold text-slate-900">
                    {p.nameVi}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {p.schoolName}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* BƯỚC 2: NHẬP TỪNG MÃ HỌC PHẦN */}
      {step === 2 && (
        <section
          aria-label="Bước 2: Nhập từng mã học phần"
          className="grid grid-cols-1 gap-5 lg:grid-cols-12"
        >
          {/* Left: Course Code Input + CTĐT Quick-Pick */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-[#c8102e]">
                    Bước 2 / 4
                  </span>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    Nhập từng mã học phần dự kiến học
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Gõ từng mã (VD: <code className="rounded bg-slate-100 px-1 font-mono">IT3011</code>,{" "}
                    <code className="rounded bg-slate-100 px-1 font-mono">MI1111</code>) hoặc dán nhiều mã cách nhau bởi dấu phẩy / khoảng trắng rồi nhấn{" "}
                    <strong>Enter</strong>.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCustomPrefill(null);
                    setCustomModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tự thêm môn ngoài TKB</span>
                </button>
              </div>

              <div ref={searchBoxRef} className="relative mt-4">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={searchText}
                      onFocus={() => setSearchFocused(true)}
                      onChange={(e) => {
                        setSearchText(e.target.value);
                        setSearchFocused(true);
                        setSearchHighlightIdx(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown" && searchSuggestions.length > 0) {
                          e.preventDefault();
                          setSearchHighlightIdx((i) => (i + 1) % searchSuggestions.length);
                        } else if (e.key === "ArrowUp" && searchSuggestions.length > 0) {
                          e.preventDefault();
                          setSearchHighlightIdx(
                            (i) => (i - 1 + searchSuggestions.length) % searchSuggestions.length
                          );
                        } else if (e.key === "Escape") {
                          setSearchFocused(false);
                        } else if (e.key === "Enter") {
                          e.preventDefault();
                          if (
                            searchFocused &&
                            searchSuggestions.length > 0 &&
                            parseBulkCourseCodes(searchText).length <= 1
                          ) {
                            const picked = searchSuggestions[searchHighlightIdx]?.item;
                            if (picked) {
                              handleAddFromSearch(picked.courseId);
                              return;
                            }
                          }
                          handleAddFromSearch();
                        }
                      }}
                      placeholder="Nhập mã HP (VD: MI1111, IT3011, SSH1111) hoặc tên môn..."
                      aria-label="Nhập mã học phần"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
                    />
                    {searchText && (
                      <button
                        type="button"
                        aria-label="Xóa ô nhập mã học phần"
                        onClick={() => setSearchText("")}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddFromSearch()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#c8102e] px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#9e0b22]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Thêm</span>
                  </button>
                </div>

                {/* Autocomplete dropdown */}
                {searchFocused && searchSuggestions.length > 0 && (
                  <div
                    role="listbox"
                    aria-label="Gợi ý mã học phần"
                    className="absolute z-30 mt-1.5 max-h-80 w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
                  >
                    {searchSuggestions.map(({ item, inCurriculum }, idx) => {
                      const already = addedCourseSet.has(item.courseId);
                      const highlighted = idx === searchHighlightIdx;
                      return (
                        <button
                          key={item.courseId}
                          type="button"
                          role="option"
                          aria-selected={highlighted}
                          onMouseEnter={() => setSearchHighlightIdx(idx)}
                          onClick={() => handleAddFromSearch(item.courseId)}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                            highlighted ? "bg-rose-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold text-[#c8102e]">
                                {item.courseId}
                              </span>
                              {inCurriculum && selectedProgramCode && (
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Trong {selectedProgramCode}
                                </span>
                              )}
                              {already && (
                                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                  Đã thêm
                                </span>
                              )}
                            </div>
                            <p className="truncate text-xs font-medium text-slate-800">
                              {item.nameVi}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                              item.classCount > 0
                                ? "bg-sky-50 text-sky-800"
                                : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {item.classCount > 0 ? `${item.classCount} lớp` : "Chưa mở"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* CTĐT Quick-Pick Panel (if user chose a program in B1) */}
            {selectedProgramCode ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#c8102e]" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Chọn nhanh từ CTĐT {selectedProgramCode}
                    </h3>
                    {loadingCurriculum && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c8102e]" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/nganh/${encodeURIComponent(selectedProgramCode)}`}
                      className="text-xs font-semibold text-[#c8102e] hover:underline"
                    >
                      Xem đầy đủ CTĐT ↗
                    </Link>
                    {activeRoadmapSemCourses.length > 0 && (
                      <button
                        type="button"
                        onClick={handleAddAllSemesterCourses}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-700"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>+ Thêm cả kỳ ({activeRoadmapSemCourses.length})</span>
                      </button>
                    )}
                  </div>
                </div>

                {roadmapSemOptions.length > 0 ? (
                  <>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {roadmapSemOptions.map((opt) => {
                        const active =
                          opt.value === (selectedRoadmapSem || roadmapSemOptions[0]?.value);
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setSelectedRoadmapSem(opt.value)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                              active
                                ? "bg-[#c8102e] text-white"
                                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            }`}
                          >
                            {opt.label} ({opt.courses.length})
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                      {activeRoadmapSemCourses.map((c) => {
                        const cid = c.courseId?.toUpperCase() || "";
                        const added = cid ? addedCourseSet.has(cid) : false;
                        const openCount = cid ? (classesByCourse[cid]?.length ?? 0) : 0;
                        return (
                          <button
                            key={`${cid}-${c.nameVi}`}
                            type="button"
                            disabled={!cid}
                            onClick={() =>
                              added ? removeCourse(cid) : handleAddSingleCurriculumCourse(c)
                            }
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                              added
                                ? "border-emerald-300 bg-emerald-50/70 text-emerald-950"
                                : "border-slate-200 bg-slate-50/60 hover:border-[#c8102e] hover:bg-rose-50/40"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs font-extrabold text-[#c8102e]">
                                  {cid || "—"}
                                </span>
                                <span className="text-[10.5px] font-semibold text-slate-500">
                                  {c.credits} TC
                                </span>
                              </div>
                              <p className="truncate text-xs font-medium text-slate-800">
                                {c.nameVi}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                  openCount > 0
                                    ? "bg-white text-slate-700 ring-1 ring-slate-200"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {openCount > 0 ? `${openCount} lớp` : "0 lớp"}
                              </span>
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded-full ${
                                  added
                                    ? "bg-emerald-600 text-white"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {added ? (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                )}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">
                    {loadingCurriculum
                      ? "Đang tải danh sách môn theo kỳ của CTĐT..."
                      : "Bạn có thể nhập trực tiếp mã học phần ở ô tìm kiếm phía trên."}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
                <p className="text-xs text-slate-600">
                  Chưa chọn CTĐT? Quay lại Bước 1 để bật gợi ý môn theo kỳ và tự động lọc đúng hệ lớp.
                </p>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="shrink-0 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                >
                  Chọn CTĐT (B1)
                </button>
              </div>
            )}
          </div>

          {/* Right: Added Courses Bag + Continue to Step 3 */}
          <div className="lg:col-span-5">
            <div className="sticky top-20 flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Danh sách môn dự kiến ({activeCourses.length})
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {summaryStats.totalCredits} TCHT · {summaryStats.totalTchp} TCHP
                    {summaryStats.estTuition !== null && (
                      <> · Ước tính {formatVnd(summaryStats.estTuition)}</>
                    )}
                  </p>
                </div>
                {activeCourses.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateActivePlan((p) => ({
                        ...p,
                        courses: [],
                        selectedClassIds: [],
                        pinnedClassIds: [],
                      }))
                    }
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Xóa hết
                  </button>
                )}
              </div>

              {activeCourses.length === 0 ? (
                <div className="my-8 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
                  <Search className="h-7 w-7 text-slate-300" aria-hidden="true" />
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    Chưa có mã học phần nào
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Nhập mã học phần ở bên trái hoặc bấm vào các môn gợi ý từ CTĐT để thêm vào danh sách.
                  </p>
                </div>
              ) : (
                <ul className="my-3 max-h-[360px] space-y-2 overflow-y-auto pr-1">
                  {activeCourses.map((c) => {
                    const color = getCourseColor(c.colorIndex);
                    const totalCls = classesByCourse[c.courseId]?.length ?? 0;
                    return (
                      <li
                        key={c.courseId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`h-3 w-3 shrink-0 rounded-full ${color.dot}`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold text-slate-900">
                                {c.courseId}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                  totalCls > 0
                                    ? "bg-sky-50 text-sky-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {totalCls > 0 ? `${totalCls} lớp mở` : "Chưa có lớp"}
                              </span>
                            </div>
                            <p className="truncate text-xs text-slate-600">{c.nameVi}</p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {totalCls === 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomPrefill({
                                  courseId: c.courseId,
                                  courseNameVi: c.nameVi,
                                  credits: c.credits || 3,
                                });
                                setCustomModalOpen(true);
                              }}
                              className="rounded-lg bg-amber-100 px-2 py-1 text-[10.5px] font-bold text-amber-900 hover:bg-amber-200"
                            >
                              + Tự tạo lớp
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Xóa môn ${c.courseId}`}
                            onClick={() => removeCourse(c.courseId)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="mt-2 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đổi CTĐT (B1)</span>
                </button>
                <button
                  type="button"
                  disabled={activeCourses.length === 0}
                  onClick={() => {
                    if (!effectiveFocusedCourseId && activeCourses[0]) {
                      setFocusedCourseId(activeCourses[0].courseId);
                    }
                    setStep(3);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#c8102e] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#9e0b22] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span>Xem lớp trên lịch (B3)</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BƯỚC 3: HIỆN LỚP KHẢ DỤNG TRỰC TIẾP TRÊN LỊCH & CHỌN LỚP */}
      {step === 3 && (
        <section
          aria-label="Bước 3: Chọn lớp khả dụng trực tiếp trên lịch"
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          {/* Left Compact Course Queue Rail */}
          <aside className="space-y-3 lg:col-span-4 xl:col-span-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                  Học phần ({completedCoursesCount}/{activeCourses.length} xong)
                </h2>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="text-[11px] font-semibold text-[#c8102e] hover:underline"
                >
                  + Thêm từ B2
                </button>
              </div>

              {/* Quick inline add course */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddFromSearch();
                }}
                className="mt-2.5 flex gap-1.5"
              >
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Thêm nhanh mã HP (VD: IT3011)..."
                  aria-label="Thêm nhanh mã học phần"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Thêm mã học phần"
                  className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#c8102e]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </form>

              {/* Course Queue List */}
              <div className="mt-3 max-h-[430px] space-y-2 overflow-y-auto pr-0.5">
                {activeCourses.map((c) => {
                  const color = getCourseColor(c.colorIndex);
                  const status = courseStatusMap.get(c.courseId);
                  const isFocused = c.courseId === effectiveFocusedCourseId;
                  const chosen = selectedClasses.filter((cls) => cls.courseId === c.courseId);
                  const totalCls = classesByCourse[c.courseId]?.length ?? 0;

                  return (
                    <div
                      key={c.courseId}
                      onClick={() => {
                        setFocusedCourseId(c.courseId);
                        setComponentMode("auto");
                      }}
                      className={`cursor-pointer rounded-xl border p-2.5 transition-all ${
                        isFocused
                          ? "border-[#c8102e] bg-rose-50/50 ring-2 ring-[#c8102e]/15"
                          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full ${color.dot}`}
                            aria-hidden="true"
                          />
                          <span className="font-mono text-xs font-extrabold text-slate-900">
                            {c.courseId}
                          </span>
                          {status?.status === "complete" ? (
                            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Đủ lớp
                            </span>
                          ) : status && status.status !== "empty" ? (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Thiếu thành phần
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Chưa chọn
                            </span>
                          )}
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title="Đổi màu môn trên lịch"
                            aria-label={`Đổi màu môn ${c.courseId}`}
                            onClick={() => cycleCourseColor(c.courseId)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Palette className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Tự thêm lớp tùy chỉnh"
                            aria-label={`Tự thêm lớp cho ${c.courseId}`}
                            onClick={() => {
                              setCustomPrefill({
                                courseId: c.courseId,
                                courseNameVi: c.nameVi,
                                credits: c.credits || 3,
                              });
                              setCustomModalOpen(true);
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Xóa môn khỏi phương án"
                            aria-label={`Xóa môn ${c.courseId}`}
                            onClick={() => removeCourse(c.courseId)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <p className="mt-1 truncate text-[11.5px] font-medium text-slate-700">
                        {c.nameVi}
                      </p>

                      {isFocused && (
                        <p className="mt-1 text-[10px] font-bold text-[#c8102e]">
                          ● Đang hiển thị lớp khả dụng trên lịch ({totalCls} lớp)
                        </p>
                      )}

                      {chosen.length > 0 && (
                        <div
                          className="mt-2 flex flex-wrap gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {chosen.map((cls) => (
                            <span
                              key={cls.classId}
                              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${color.bg} ${color.border} ${color.text}`}
                            >
                              <span>
                                #{cls.classId} {cls.classType}
                              </span>
                              <button
                                type="button"
                                aria-label={`Bỏ chọn lớp ${cls.classId}`}
                                onClick={() => toggleSelectClass(cls)}
                                className="rounded hover:bg-white/70"
                              >
                                <X className="h-2.5 w-2.5" aria-hidden="true" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Fallback List of Available Classes for Focused Course */}
            {focusedCourse && focusedAvailable && (
              <details
                open={
                  focusedAvailable.unscheduledCandidates.length > 0 ||
                  (focusedAvailable.candidateClasses.length === 0 &&
                    focusedAvailable.stats.totalRaw > 0)
                }
                className="group rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-3 text-xs font-bold text-slate-800 select-none hover:bg-slate-50">
                  <span>
                    Xem dạng danh sách ({focusedAvailable.candidateClasses.length} lớp{" "}
                    {focusedCourse.courseId})
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="max-h-72 space-y-1.5 overflow-y-auto border-t border-slate-100 p-2.5">
                  {focusedAvailable.candidateClasses.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-slate-500">
                      Không có lớp nào khớp bộ lọc hiện tại.
                    </p>
                  ) : (
                    focusedAvailable.candidateClasses.map((cls) => (
                      <ClassOptionRow
                        key={cls.classId}
                        cls={cls}
                        isSelected={Boolean(
                          activePlan?.selectedClassIds.includes(cls.classId)
                        )}
                        isPinned={pinnedSet.has(cls.classId)}
                        selectedClasses={selectedClasses}
                        onSelect={() => toggleSelectClass(cls)}
                        onHover={setHoveredClass}
                        onTogglePin={() => togglePinClass(cls.classId)}
                      />
                    ))
                  )}
                </div>
              </details>
            )}
          </aside>

          {/* Right Main Interactive Calendar & Controls */}
          <div className="space-y-3 lg:col-span-8 xl:col-span-9">
            {/* Focused Course Banner + Component Mode + Smart Actions */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10.5px] font-bold text-[#c8102e]">
                      Bước 3 / 4
                    </span>
                    {focusedCourse && (
                      <>
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            getCourseColor(focusedCourse.colorIndex).dot
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-sm font-extrabold text-slate-900">
                          {focusedCourse.courseId}
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-700">
                          {focusedCourse.nameVi}
                        </span>
                      </>
                    )}
                  </div>
                  {focusedAvailable && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#c8102e]" aria-hidden="true" />
                      <span>{focusedAvailable.phaseHint}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Gợi ý tự động</span>
                  </button>
                  <button
                    type="button"
                    onClick={focusNextIncompleteCourse}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#c8102e]"
                  >
                    <span>
                      {completedCoursesCount === activeCourses.length
                        ? "Đã đủ môn → Chốt lịch (B4)"
                        : "Môn chưa xếp tiếp theo"}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Filter Strip */}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                  <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                  Lọc lớp:
                </span>

                {/* Component mode pills (when course has LT/BT/TN) */}
                {focusedCourseStructure &&
                  (focusedCourseStructure.ltParents.length > 0 ||
                    focusedCourseStructure.labClasses.length > 0) && (
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                      {(
                        [
                          { id: "auto", label: "Tự động" },
                          ...(focusedCourseStructure.ltParents.length > 0
                            ? [
                                { id: "lecture", label: "LT" },
                                { id: "bt", label: "BT kèm" },
                              ]
                            : []),
                          ...(focusedCourseStructure.labClasses.length > 0
                            ? [{ id: "lab", label: "TN" }]
                            : []),
                          { id: "all", label: "Tất cả" },
                        ] as Array<{ id: TimetableComponentMode; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setComponentMode(m.id)}
                          className={`rounded-md px-2 py-0.5 transition-colors ${
                            componentMode === m.id
                              ? "bg-[#c8102e] text-white"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}

                {/* Shift filter */}
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { id: "ALL", label: "Cả ngày" },
                      { id: "Sáng", label: "Sáng" },
                      { id: "Chiều", label: "Chiều" },
                    ] as Array<{ id: TimetableShiftFilter; label: string }>
                  ).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => setShiftFilter(sh.id)}
                      className={`rounded-md px-2 py-0.5 transition-colors ${
                        shiftFilter === sh.id
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>

                {/* Program group */}
                <select
                  aria-label="Lọc theo hệ lớp"
                  value={programGroupFilter}
                  onChange={(e) => setProgramGroupFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-[#c8102e] focus:outline-none"
                >
                  <option value="ALL">Hệ: Tất cả</option>
                  {allProgramTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      Hệ: {pt}
                    </option>
                  ))}
                </select>

                {/* Week selector */}
                <select
                  aria-label="Xem theo tuần học"
                  value={selectedWeek === "all" ? "all" : String(selectedWeek)}
                  onChange={(e) =>
                    setSelectedWeek(
                      e.target.value === "all" ? "all" : Number(e.target.value)
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-[#c8102e] focus:outline-none"
                >
                  <option value="all">Xem: Cả kỳ</option>
                  {weekOptions.map((w) => (
                    <option key={w} value={w}>
                      Tuần {w}
                    </option>
                  ))}
                </select>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={hideConflicts}
                    onChange={(e) => setHideConflicts(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#c8102e]"
                  />
                  <span>Ẩn trùng lịch</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={hideFullOrClosed}
                    onChange={(e) => setHideFullOrClosed(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#c8102e]"
                  />
                  <span>Ẩn lớp đầy/hủy</span>
                </label>
              </div>

              {/* 0-candidate Smart Filter Recovery Banner */}
              {focusedAvailable &&
                focusedAvailable.stats.totalRaw > 0 &&
                focusedAvailable.candidateClasses.length === 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <div>
                      <strong>0 lớp khả dụng hiển thị</strong> trong tổng số{" "}
                      {focusedAvailable.stats.totalRaw} lớp của {focusedCourse?.courseId} (
                      {focusedAvailable.stats.hiddenByProgram > 0 &&
                        `ẩn theo hệ: ${focusedAvailable.stats.hiddenByProgram}; `}
                      {focusedAvailable.stats.hiddenByConflict > 0 &&
                        `ẩn do trùng lịch: ${focusedAvailable.stats.hiddenByConflict}; `}
                      {focusedAvailable.stats.hiddenByFullOrClosed > 0 &&
                        `ẩn đầy/hủy: ${focusedAvailable.stats.hiddenByFullOrClosed}; `}
                      {focusedAvailable.stats.hiddenByShift > 0 &&
                        `ẩn theo kíp: ${focusedAvailable.stats.hiddenByShift}`}
                      ).
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {focusedAvailable.stats.hiddenByProgram > 0 && (
                        <button
                          type="button"
                          onClick={() => setProgramGroupFilter("ALL")}
                          className="rounded-lg bg-amber-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-800"
                        >
                          Mở tất cả hệ lớp
                        </button>
                      )}
                      {focusedAvailable.stats.hiddenByConflict > 0 && (
                        <button
                          type="button"
                          onClick={() => setHideConflicts(false)}
                          className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          Hiện cả lớp trùng
                        </button>
                      )}
                      {focusedAvailable.stats.hiddenByFullOrClosed > 0 && (
                        <button
                          type="button"
                          onClick={() => setHideFullOrClosed(false)}
                          className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          Hiện lớp đã đầy
                        </button>
                      )}
                      {focusedAvailable.stats.hiddenByShift > 0 && (
                        <button
                          type="button"
                          onClick={() => setShiftFilter("ALL")}
                          className="rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          Xem cả ngày
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {/* Live Conflict Alert */}
              {conflicts.length > 0 && (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Phát hiện {conflicts.length} xung đột lịch học:</span>
                  </div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px]">
                    {conflicts.slice(0, 4).map((cf, i) => (
                      <li key={i}>
                        <strong>
                          {cf.courseIdA} (#{cf.classIdA})
                        </strong>{" "}
                        trùng{" "}
                        <strong>
                          {cf.courseIdB} (#{cf.classIdB})
                        </strong>{" "}
                        vào {formatDayLabel(cf.dayOfWeek)} ({cf.overlapTimeLabel}, tuần{" "}
                        {cf.overlapWeeks.slice(0, 5).join(",")}
                        {cf.overlapWeeks.length > 5 ? "..." : ""})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Interactive Weekly Grid with Candidate Overlay */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-600">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded border-l-4 border-[#c8102e] bg-rose-100" />
                    <span>Khối đậm = Lớp đã chọn</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded border border-dashed border-[#c8102e] bg-white" />
                    <span>
                      Khối nét đứt = Lớp khả dụng của{" "}
                      <strong className="font-mono text-[#c8102e]">
                        {effectiveFocusedCourseId}
                      </strong>{" "}
                      (bấm trực tiếp để chọn)
                    </span>
                  </span>
                </div>
                {focusedAvailable && (
                  <span className="font-semibold text-slate-700 tabular-nums">
                    Đang hiện {focusedAvailable.candidateClasses.length} lớp khả dụng
                  </span>
                )}
              </div>

              <WeeklyGrid
                selectedClasses={selectedClasses}
                hoveredClass={hoveredClass}
                candidateClasses={focusedAvailable?.candidateClasses ?? []}
                focusedCourseId={effectiveFocusedCourseId}
                conflicts={conflicts}
                selectedWeek={selectedWeek}
                colorIndexByCourse={colorIndexByCourse}
                pinnedClassIds={pinnedSet}
                copiedClassId={copiedClassId}
                onSelectEvent={setActiveEventClass}
                onPickCandidateClass={toggleSelectClass}
                onPickCandidateSlot={setActiveCandidateSlot}
                onHoverClass={setHoveredClass}
                onCopyClassId={handleCopyClassId}
                onRemoveClass={(cid) => {
                  const target = classById.get(cid);
                  if (target) toggleSelectClass(target);
                }}
                onTogglePin={togglePinClass}
              />
            </div>

            {/* Unscheduled classes quick selector (Đồ án / Thực tập / E-learning) */}
            {focusedAvailable && focusedAvailable.unscheduledCandidates.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
                <p className="text-xs font-bold text-amber-950">
                  Các lớp không có khung giờ cố định của {focusedCourse?.courseId} (Đồ án / Thực tập / Trực tuyến):
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {focusedAvailable.unscheduledCandidates.map((cls) => {
                    const isSel = Boolean(
                      activePlan?.selectedClassIds.includes(cls.classId)
                    );
                    return (
                      <button
                        key={cls.classId}
                        type="button"
                        onClick={() => toggleSelectClass(cls)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                          isSel
                            ? "border-[#c8102e] bg-[#c8102e] text-white"
                            : "border-amber-300 bg-white text-amber-950 hover:border-[#c8102e]"
                        }`}
                      >
                        <span className="font-mono">#{cls.classId}</span>
                        <span>{cls.classType}</span>
                        <span className="text-[10.5px] opacity-80">
                          ({cls.maxCapacity !== null && cls.maxCapacity > 0 ? `${cls.registeredCount ?? 0}/${cls.maxCapacity}` : "Mở"})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 3 Bottom Bar -> Advance to Step 4 */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sửa môn (B2)</span>
                </button>
                <p className="text-xs text-slate-600 tabular-nums">
                  Đã xếp{" "}
                  <strong className="text-slate-900">
                    {completedCoursesCount}/{activeCourses.length} môn
                  </strong>{" "}
                  · <strong>{selectedClasses.length} lớp</strong> ·{" "}
                  <strong>{summaryStats.totalCredits} TC</strong>
                  {conflicts.length > 0 ? (
                    <span className="ml-1.5 font-bold text-rose-700">
                      · {conflicts.length} trùng lịch
                    </span>
                  ) : (
                    <span className="ml-1.5 font-bold text-emerald-700">
                      · 0 trùng lịch
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#c8102e] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#9e0b22]"
              >
                <span>Chốt lịch & Lấy mã ĐKHP (B4)</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* BƯỚC 4: CHỐT LỊCH & XUẤT MÃ ĐKHP */}
      {step === 4 && (
        <section
          aria-label="Bước 4: Chốt lịch học và lấy mã đăng ký học phần"
          className="space-y-4"
        >
          {/* Readiness Status Banner */}
          <div
            className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
              selectedClasses.length > 0 &&
              conflicts.length === 0 &&
              completedCoursesCount === activeCourses.length
                ? "border-emerald-200 bg-emerald-50/80"
                : "border-amber-200 bg-amber-50/80"
            }`}
          >
            <div className="flex items-start gap-3">
              {selectedClasses.length > 0 &&
              conflicts.length === 0 &&
              completedCoursesCount === activeCourses.length ? (
                <CheckCircle2
                  className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className="mt-0.5 h-6 w-6 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
              )}
              <div>
                <span className="inline-flex items-center rounded-full bg-white/80 px-2 py-0.5 text-[10.5px] font-bold text-slate-700">
                  Bước 4 / 4 · Chốt lịch
                </span>
                <h2 className="mt-0.5 text-base font-bold text-slate-900 sm:text-lg">
                  {selectedClasses.length > 0 &&
                  conflicts.length === 0 &&
                  completedCoursesCount === activeCourses.length
                    ? "Thời khóa biểu đã hoàn tất — Sẵn sàng đăng ký trên SIS/eHUST!"
                    : selectedClasses.length === 0
                      ? "Chưa có lớp học nào được chọn"
                      : conflicts.length > 0
                        ? `Còn ${conflicts.length} xung đột lịch học cần xử lý`
                        : `Đã xếp xong ${completedCoursesCount}/${activeCourses.length} môn (còn môn chưa chọn đủ lớp)`}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Kiểm tra lại danh sách mã lớp ĐKHP bên dưới, sao chép 1 chạm hoặc tải file{" "}
                  <code className="rounded bg-white/70 px-1 font-mono">.ics</code> về lịch điện thoại.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:border-[#c8102e] hover:text-[#c8102e]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quay lại B3 sửa lớp</span>
              </button>
              <button
                type="button"
                onClick={handleDuplicatePlan}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Nhân bản phương án</span>
              </button>
            </div>
          </div>

          {/* 4 Summary Metric Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-slate-500">
                Môn &amp; Lớp đã chốt
              </p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {completedCoursesCount}/{activeCourses.length} môn
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                {selectedClasses.length} mã lớp ĐKHP
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-slate-500">
                Tổng khối lượng học tập
              </p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {summaryStats.totalCredits} TCHT
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                ≈ {summaryStats.totalTchp} TCHP
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-slate-500">
                Ngày đi học trong tuần
              </p>
              <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                {summaryStats.activeDays.length} ngày/tuần
              </p>
              <p className="truncate text-xs text-slate-600">
                {summaryStats.activeDays.length > 0
                  ? summaryStats.activeDays.map(formatShortDayLabel).join(" · ")
                  : "Chưa có buổi cố định"}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-slate-500">
                Dự kiến học phí kỳ này
              </p>
              <p className="mt-1 text-xl font-extrabold text-[#c8102e] tabular-nums">
                {summaryStats.estTuition !== null
                  ? formatVnd(summaryStats.estTuition)
                  : "Theo CTĐT"}
              </p>
              <p className="truncate text-xs text-slate-600">
                {selectedProgramSummary
                  ? `Đơn giá ${selectedProgramSummary.programCode}`
                  : "Chọn CTĐT ở B1 để ước tính"}
              </p>
            </div>
          </div>

          {/* Registration Codes Copy Card (SIS / eHUST) */}
          <div className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50/70 via-white to-white p-5 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                  Danh sách Mã lớp ĐKHP ({selectedClasses.length} mã)
                </h3>
                <p className="text-xs text-slate-600">
                  Bấm từng mã để copy nhanh, hoặc chọn kiểu ngăn cách rồi copy toàn bộ dán vào cổng đăng ký học phần.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { id: "newline", label: "Xuống dòng" },
                      { id: "comma", label: "Dấu phẩy" },
                      { id: "space", label: "Khoảng trắng" },
                    ] as const
                  ).map((sep) => (
                    <button
                      key={sep.id}
                      type="button"
                      onClick={() => setCopySeparator(sep.id)}
                      className={`rounded-md px-2 py-1 ${
                        copySeparator === sep.id
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {sep.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={selectedClasses.length === 0}
                  onClick={handleCopyAllCodes}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#9e0b22] disabled:opacity-45"
                >
                  {copiedAllCodes ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {copiedAllCodes
                      ? "Đã sao chép tất cả!"
                      : `Copy tất cả (${selectedClasses.length} mã)`}
                  </span>
                </button>
              </div>
            </div>

            {selectedClasses.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {selectedClasses.map((cls) => {
                  const color = getCourseColor(colorIndexByCourse[cls.courseId] ?? 0);
                  const isCopied = copiedClassId === cls.classId;
                  return (
                    <button
                      key={cls.classId}
                      type="button"
                      onClick={() => handleCopyClassId(cls.classId)}
                      title="Bấm để sao chép mã lớp này"
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition-all hover:shadow-xs ${color.bg} ${color.border} ${color.text}`}
                    >
                      <span className="font-mono text-xs font-extrabold">
                        {cls.classId}
                      </span>
                      <span className="text-[11px] font-semibold opacity-90">
                        {cls.courseId} · {cls.classType}
                      </span>
                      {isCopied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3 opacity-60" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                Chưa có lớp nào được chọn. Hãy quay lại Bước 3 để bấm chọn lớp trên lịch.
              </p>
            )}
          </div>

          {/* Finalized Schedule View + Export Toolbar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setStep4ViewMode("grid")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${
                      step4ViewMode === "grid"
                        ? "bg-white text-[#c8102e] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lưới tuần</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep4ViewMode("table")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${
                      step4ViewMode === "table"
                        ? "bg-white text-[#c8102e] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Bảng chi tiết</span>
                  </button>
                </div>

                {step4ViewMode === "grid" && (
                  <select
                    aria-label="Chọn tuần xem lịch chốt"
                    value={selectedWeek === "all" ? "all" : String(selectedWeek)}
                    onChange={(e) =>
                      setSelectedWeek(
                        e.target.value === "all" ? "all" : Number(e.target.value)
                      )
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    <option value="all">Xem: Cả kỳ</option>
                    {weekOptions.map((w) => (
                      <option key={w} value={w}>
                        Tuần {w}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportIcs}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xuất .ics</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xuất CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Lưu JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>In lịch</span>
                </button>
              </div>
            </div>

            {step4ViewMode === "grid" ? (
              <WeeklyGrid
                selectedClasses={selectedClasses}
                hoveredClass={null}
                candidateClasses={[]}
                focusedCourseId={null}
                conflicts={conflicts}
                selectedWeek={selectedWeek}
                colorIndexByCourse={colorIndexByCourse}
                pinnedClassIds={pinnedSet}
                copiedClassId={copiedClassId}
                readOnly
                onSelectEvent={setActiveEventClass}
                onCopyClassId={handleCopyClassId}
                onRemoveClass={(cid) => {
                  const target = classById.get(cid);
                  if (target) toggleSelectClass(target);
                }}
                onTogglePin={togglePinClass}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                    <tr>
                      <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                        Mã lớp
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                        Mã HP &amp; Tên học phần
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                        Loại / Kèm
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                        Lịch học (Thứ · Giờ · Phòng · Tuần)
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                        Sĩ số
                      </th>
                      <th scope="col" className="border-b border-slate-200 px-3 py-2.5 text-right">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedClasses.map((cls) => (
                      <tr key={cls.classId} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-mono font-extrabold text-[#c8102e]">
                          {cls.classId}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono font-bold text-slate-900">
                            {cls.courseId}
                          </span>
                          <p className="text-[11px] text-slate-600">{cls.courseNameVi}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                            {cls.classType}
                          </span>
                          {cls.companionClassId && (
                            <p className="mt-0.5 font-mono text-[10.5px] text-slate-500">
                              Kèm #{cls.companionClassId}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {cls.sessions.length === 0 ? (
                            <span className="text-slate-400 italic">Không cố định giờ</span>
                          ) : (
                            <div className="space-y-0.5">
                              {cls.sessions.map((s, idx) => (
                                <p key={idx} className="text-[11px] text-slate-700">
                                  <strong>{formatShortDayLabel(s.dayOfWeek)}</strong>{" "}
                                  {s.timeRange} · {s.room || "—"} (T: {s.weeksRaw})
                                </p>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-slate-700 tabular-nums">
                          {cls.maxCapacity !== null && cls.maxCapacity > 0 ? `${cls.registeredCount ?? 0}/${cls.maxCapacity}` : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleCopyClassId(cls.classId)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
                          >
                            {copiedClassId === cls.classId ? (
                              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>Copy</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Multi-Room Candidate Slot Picker Modal (when clicking "+ N lớp" on grid in B3) */}
      {activeCandidateSlot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chọn lớp trong khung giờ"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setActiveCandidateSlot(null)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div>
                <span className="rounded-md bg-rose-100 px-2 py-0.5 font-mono text-[11px] font-bold text-[#c8102e]">
                  {activeCandidateSlot.classes[0]?.courseId}
                </span>
                <h3 className="mt-1 text-sm font-bold text-slate-900">
                  {formatDayLabel(activeCandidateSlot.dayOfWeek)} ·{" "}
                  {formatMinutesToClock(activeCandidateSlot.startMinutes)}–
                  {formatMinutesToClock(activeCandidateSlot.endMinutes)}
                </h3>
                <p className="text-xs text-slate-600">
                  Có {activeCandidateSlot.classes.length} lớp song song ở khung giờ này — bấm 1 lớp để đưa lên lịch:
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng cửa sổ chọn lớp"
                onClick={() => setActiveCandidateSlot(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2 overflow-y-auto p-4">
              {activeCandidateSlot.classes.map((cls) => (
                <ClassOptionRow
                  key={cls.classId}
                  cls={cls}
                  isSelected={Boolean(
                    activePlan?.selectedClassIds.includes(cls.classId)
                  )}
                  isPinned={pinnedSet.has(cls.classId)}
                  selectedClasses={selectedClasses}
                  onSelect={() => {
                    toggleSelectClass(cls);
                    setActiveCandidateSlot(null);
                  }}
                  onHover={setHoveredClass}
                  onTogglePin={() => togglePinClass(cls.classId)}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Selected Class Detail Modal */}
      {activeEventClass && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Chi tiết lớp học đã chọn"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setActiveEventClass(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-[#c8102e] px-2 py-0.5 font-mono text-xs font-bold text-white">
                    #{activeEventClass.classId}
                  </span>
                  <span className="rounded bg-slate-200 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                    {activeEventClass.courseId}
                  </span>
                  <span className="rounded bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-900">
                    {activeEventClass.classType}
                  </span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-slate-900">
                  {activeEventClass.courseNameVi}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng chi tiết lớp"
                onClick={() => setActiveEventClass(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs text-slate-700">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
                <div>
                  <span className="text-[10.5px] text-slate-500">Hệ đào tạo</span>
                  <p className="font-semibold text-slate-900">
                    {activeEventClass.programGroup || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[10.5px] text-slate-500">Sĩ số / Trạng thái</span>
                  <p className="font-semibold text-slate-900 tabular-nums">
                    {activeEventClass.maxCapacity !== null &&
                    activeEventClass.maxCapacity > 0
                      ? `${activeEventClass.registeredCount ?? 0}/${activeEventClass.maxCapacity}`
                      : "—"}{" "}
                    · {activeEventClass.status || "Đang mở"}
                  </p>
                </div>
                {activeEventClass.companionClassId && (
                  <div className="col-span-2">
                    <span className="text-[10.5px] text-slate-500">Lớp lý thuyết kèm</span>
                    <p className="font-mono font-bold text-[#c8102e]">
                      #{activeEventClass.companionClassId}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <p className="font-bold text-slate-800">Các buổi học trong tuần:</p>
                <ul className="mt-1.5 space-y-1">
                  {activeEventClass.sessions.map((s, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5"
                    >
                      <strong>{formatDayLabel(s.dayOfWeek)}</strong> · {s.timeRange} ·{" "}
                      Phòng <strong>{s.room || "—"}</strong> · Tuần {s.weeksRaw}
                    </li>
                  ))}
                </ul>
              </div>

              {activeEventClass.note && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">
                  <strong>Ghi chú:</strong> {activeEventClass.note}
                </p>
              )}

              <div>
                <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                  Đổi màu môn {activeEventClass.courseId}:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {COURSE_PALETTE.map((pal, idx) => (
                    <button
                      key={pal.name}
                      type="button"
                      aria-label={`Chọn màu ${pal.name}`}
                      onClick={() =>
                        cycleCourseColor(activeEventClass.courseId, idx)
                      }
                      className={`h-6 w-6 rounded-full border-2 ${pal.dot} ${
                        (colorIndexByCourse[activeEventClass.courseId] ?? 0) === idx
                          ? "border-slate-900 scale-110"
                          : "border-white"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCopyClassId(activeEventClass.classId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-[#c8102e]"
                >
                  {copiedClassId === activeEventClass.classId ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Copy mã lớp</span>
                </button>
                <button
                  type="button"
                  onClick={() => togglePinClass(activeEventClass.classId)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                    pinnedSet.has(activeEventClass.classId)
                      ? "border-amber-300 bg-amber-100 text-amber-900"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {pinnedSet.has(activeEventClass.classId) ? "Đã ghim" : "Ghim lớp"}
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  toggleSelectClass(activeEventClass);
                  setActiveEventClass(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gỡ khỏi lịch</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Class Modal */}
      <CustomClassModal
        open={customModalOpen}
        prefillCourse={customPrefill}
        onClose={() => {
          setCustomModalOpen(false);
          setCustomPrefill(null);
        }}
        onSubmit={handleCustomClassSubmit}
      />

      {/* Auto-Scheduler Modal */}
      <AutoSchedulerModal
        open={autoModalOpen}
        courses={activeCourses}
        classesByCourse={classesByCourse}
        pinnedClassIds={pinnedSet}
        defaultProgramFilter={programGroupFilter}
        programTypes={allProgramTypes}
        onClose={() => setAutoModalOpen(false)}
        onApply={(classIds) => {
          updateActivePlan((plan) => ({
            ...plan,
            selectedClassIds: Array.from(new Set(classIds)),
          }));
          setAutoModalOpen(false);
          showToast(`Đã áp dụng TKB gợi ý (${classIds.length} lớp)`);
        }}
      />
    </div>
  );
}

interface ClassOptionRowProps {
  cls: TimetableClass;
  isSelected: boolean;
  isPinned: boolean;
  selectedClasses: TimetableClass[];
  onSelect: () => void;
  onHover: (cls: TimetableClass | null) => void;
  onTogglePin: () => void;
}

function ClassOptionRow({
  cls,
  isSelected,
  isPinned,
  selectedClasses,
  onSelect,
  onHover,
  onTogglePin,
}: ClassOptionRowProps) {
  const conflictList = useMemo(
    () => (isSelected ? [] : wouldClassConflict(cls, selectedClasses)),
    [cls, isSelected, selectedClasses]
  );
  const isFull = cls.maxCapacity !== null && cls.maxCapacity > 0 && (cls.registeredCount ?? 0) >= cls.maxCapacity;

  return (
    <div
      onMouseEnter={() => onHover(cls)}
      onMouseLeave={() => onHover(null)}
      className={`rounded-xl border p-2.5 text-xs transition-all ${
        isSelected
          ? "border-[#c8102e] bg-rose-50/70"
          : conflictList.length > 0
            ? "border-rose-200 bg-rose-50/30"
            : "border-slate-200 bg-white hover:border-[#c8102e]/60 hover:bg-slate-50/60"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onSelect}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono font-extrabold text-[#c8102e]">
              #{cls.classId}
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
              {cls.classType}
            </span>
            {cls.companionClassId && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                kèm #{cls.companionClassId}
              </span>
            )}
            {cls.programGroup && (
              <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                {cls.programGroup}
              </span>
            )}
            {cls.maxCapacity !== null && cls.maxCapacity > 0 && (
              <span
                className={`font-mono text-[10.5px] font-semibold tabular-nums ${
                  isFull ? "text-rose-600" : "text-slate-500"
                }`}
              >
                {cls.registeredCount ?? 0}/{cls.maxCapacity}
              </span>
            )}
          </div>

          <div className="mt-1 space-y-0.5 text-[11px] text-slate-700">
            {cls.sessions.length === 0 ? (
              <p className="text-slate-400 italic">Không có giờ cố định</p>
            ) : (
              cls.sessions.map((s, idx) => (
                <p key={idx} className="truncate">
                  <strong>{formatShortDayLabel(s.dayOfWeek)}</strong> {s.timeRange} ·{" "}
                  {s.room || "—"} · T:{s.weeksRaw}
                </p>
              ))
            )}
          </div>

          {cls.note && (
            <p className="mt-0.5 truncate text-[10.5px] text-slate-500">{cls.note}</p>
          )}

          {conflictList.length > 0 && (
            <p className="mt-1 text-[10.5px] font-semibold text-rose-700">
              ⚠ Trùng với {conflictList[0].courseIdB} (#
              {conflictList[0].classIdB})
            </p>
          )}
        </button>

        <div className="flex shrink-0 flex-col items-end gap-1">
          <button
            type="button"
            onClick={onSelect}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
              isSelected
                ? "bg-[#c8102e] text-white"
                : "bg-slate-900 text-white hover:bg-[#c8102e]"
            }`}
          >
            {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
            <span>{isSelected ? "Đã chọn" : "Chọn"}</span>
          </button>
          {isSelected && (
            <button
              type="button"
              onClick={onTogglePin}
              aria-label={isPinned ? "Bỏ ghim lớp" : "Ghim lớp"}
              className={`rounded p-1 ${
                isPinned
                  ? "bg-amber-100 text-amber-800"
                  : "text-slate-400 hover:bg-slate-100"
              }`}
            >
              <Pin className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
