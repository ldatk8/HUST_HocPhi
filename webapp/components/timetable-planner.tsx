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
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  List,
  Loader2,
  Palette,
  Pin,
  Plus,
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
  formatDayLabel,
  formatMinutesToClock,
  formatShortDayLabel,
  getRequiredComponentsStatus,
  parseBulkCourseCodes,
  parseTimetableCsvText,
  suggestProgramGroupForTier,
  wouldClassConflict,
} from "@/lib/calculators/timetable";
import { formatVnd, normalizeVietnameseSearch } from "@/lib/formatters";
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
  // Dataset state (default loaded from /api/timetable or uploaded CSV in IndexedDB)
  const [dataset, setDataset] = useState<TimetableDataset | null>(null);
  const [datasetSource, setDatasetSource] = useState<"default" | "uploaded">("default");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [loadingDataset, setLoadingDataset] = useState(true);
  const [datasetError, setDatasetError] = useState<string | null>(null);

  // Plans state persisted in localStorage
  const [plans, setPlans] = useState<SavedTimetablePlan[]>([]);
  const [activePlanId, setActivePlanId] = useState<string>("");
  const [hydratedPlans, setHydratedPlans] = useState(false);

  // Roadmap localStorage bridge
  const [savedRoadmaps, setSavedRoadmaps] = useState<Record<string, RoadmapUserData>>({});
  const [selectedProgramCode, setSelectedProgramCode] = useState<string>(
    initialProgramCode?.toUpperCase() || ""
  );
  const [loadedCurriculum, setLoadedCurriculum] = useState<ProgramCurriculum | null>(null);
  const [loadingCurriculum, setLoadingCurriculum] = useState(false);
  const [selectedRoadmapSem, setSelectedRoadmapSem] = useState<string>("");
  const [importMode, setImportMode] = useState<"replace" | "append">("append");
  const [roadmapExpanded, setRoadmapExpanded] = useState(true);

  // Search & filters
  const [searchText, setSearchText] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchHighlightIdx, setSearchHighlightIdx] = useState(0);
  const [programGroupFilter, setProgramGroupFilter] = useState<string>("ALL");
  const [hideFullOrClosed, setHideFullOrClosed] = useState(false);
  const [hideConflicts, setHideConflicts] = useState(false);
  const [expandedCourses, setExpandedCourses] = useState<Record<string, boolean>>({});
  const [selectedWeek, setSelectedWeek] = useState<number | "all">("all");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [mobileTab, setMobileTab] = useState<"courses" | "grid" | "codes">("courses");
  const [copySeparator, setCopySeparator] = useState<"newline" | "comma" | "space">("newline");

  // Interactive previews & modals
  const [hoveredClass, setHoveredClass] = useState<TimetableClass | null>(null);
  const [activeEventClass, setActiveEventClass] = useState<TimetableClass | null>(null);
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

  // Load saved plans & scan roadmap localStorage once on mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;

      // 1. Saved plans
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
      setPlans(nextPlans);
      setActivePlanId(nextPlans[0].id);

      // 2. Scan roadmap localStorage
      const scanned = scanSavedRoadmapPrograms() as Record<string, RoadmapUserData>;
      setSavedRoadmaps(scanned);

      if (!initialProgramCode) {
        const savedCodes = Object.keys(scanned);
        if (savedCodes.length > 0) {
          setSelectedProgramCode(savedCodes[0]);
        }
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

  // Load dataset: check IndexedDB custom CSV first, fallback to /api/timetable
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

  // Fetch curriculum when user selects a program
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

  // Merge dataset classes with user custom classes in active plan
  const { classesByCourse, classById, courseSummaryList, allProgramTypes, weekOptions } =
    useMemo(() => {
      const byCourse: Record<string, TimetableClass[]> = {};
      const byId = new Map<string, TimetableClass>();
      const progSet = new Set<string>();
      const courseMeta = new Map<
        string,
        { courseId: string; nameVi: string; nameEn: string; creditInfo: string; classCount: number; inTimetable: boolean }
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

      for (const cls of dataset?.classes ?? []) {
        pushClass(cls);
      }
      for (const custom of activePlan?.customClasses ?? []) {
        pushClass(custom);
      }

      // Add catalog courses not present in timetable so users can still add & create manual slots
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

  // Sorted program dropdown: put saved localStorage roadmaps first
  const sortedPrograms = useMemo(() => {
    return [...programs].sort((a, b) => {
      const hasA = Boolean(savedRoadmaps[a.programCode.toUpperCase()]);
      const hasB = Boolean(savedRoadmaps[b.programCode.toUpperCase()]);
      if (hasA !== hasB) return hasA ? -1 : 1;
      return a.programCode.localeCompare(b.programCode);
    });
  }, [programs, savedRoadmaps]);

  // Compute semester options for selected curriculum + localStorage overrides
  const roadmapSemOptions = useMemo(() => {
    if (!loadedCurriculum) return [];
    const userMap = savedRoadmaps[loadedCurriculum.programCode.toUpperCase()] ?? null;
    const { tiers } = buildRoadmapData(loadedCurriculum);

    const opts: Array<{ value: string; label: string; count: number; credits: number }> = [];
    if (userMap) {
      const learning = extractCoursesFromRoadmapStorage(
        loadedCurriculum,
        userMap,
        "learning_now"
      );
      if (learning.courses.length > 0) {
        const cr = learning.courses.reduce((s, c) => s + (c.credits || 0), 0);
        opts.push({
          value: "learning_now",
          label: "Đang học (từ Lộ trình)",
          count: learning.courses.length,
          credits: Math.round(cr * 10) / 10,
        });
      }
    }

    for (const t of tiers) {
      const extracted = extractCoursesFromRoadmapStorage(loadedCurriculum, userMap, t);
      if (extracted.courses.length === 0 && (t === "Kỳ Hè" || t === "Chưa xếp kỳ")) {
        continue;
      }
      const cr = extracted.courses.reduce((s, c) => s + (c.credits || 0), 0);
      opts.push({
        value: t,
        label: t,
        count: extracted.courses.length,
        credits: Math.round(cr * 10) / 10,
      });
    }
    return opts;
  }, [loadedCurriculum, savedRoadmaps]);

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
    for (const c of activeCourses) {
      map[c.courseId] = c.colorIndex;
    }
    return map;
  }, [activeCourses]);

  const conflicts = useMemo(
    () => detectScheduleConflicts(selectedClasses),
    [selectedClasses]
  );

  // Course stats summary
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
      if (cls.sessions.length === 0) {
        unscheduled.push(cls);
      } else {
        for (const s of cls.sessions) daysSet.add(s.dayOfWeek);
      }
    }

    const activeProgram = programs.find(
      (p) =>
        p.programCode.toUpperCase() ===
        (selectedProgramCode || activePlan?.linkedProgramCode || "").toUpperCase()
    );
    const estTuition =
      activeProgram && activeProgram.tuition.billingMode === "tchp"
        ? Math.round(totalTchp * activeProgram.tuition.unitPricePerTchp2026Vnd)
        : null;

    return {
      totalCredits: Math.round(totalCredits * 10) / 10,
      totalTchp: Math.round(totalTchp * 10) / 10,
      activeDays: Array.from(daysSet).sort((a, b) => a - b),
      unscheduled,
      estTuition,
    };
  }, [activeCourses, selectedClasses, catalogById, programs, selectedProgramCode, activePlan?.linkedProgramCode]);

  // Autocomplete search suggestions
  const searchSuggestions = useMemo(() => {
    const q = normalizeVietnameseSearch(searchText);
    if (!q) return [];
    const addedSet = new Set(activeCourses.map((c) => c.courseId));

    const scored: Array<{ item: (typeof courseSummaryList)[number]; score: number }> = [];
    for (const item of courseSummaryList) {
      const codeNorm = item.courseId.toLowerCase();
      const nameNorm = normalizeVietnameseSearch(item.nameVi);
      let score = -1;
      if (codeNorm === q) score = 100;
      else if (codeNorm.startsWith(q)) score = 80;
      else if (codeNorm.includes(q)) score = 50;
      else if (nameNorm.includes(q)) score = 30;
      if (score >= 0) {
        if (item.inTimetable) score += 10;
        if (addedSet.has(item.courseId)) score -= 5;
        scored.push({ item, score });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.item.courseId.localeCompare(b.item.courseId));
    return scored.slice(0, 10).map((s) => s.item);
  }, [searchText, courseSummaryList, activeCourses]);

  // Actions
  const addCoursesByEntries = useCallback(
    (entries: Array<Omit<TimetableCourseEntry, "colorIndex">>, replace = false) => {
      let addedCount = 0;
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

      if (addedCount > 0) {
        setExpandedCourses((prev) => {
          const next = { ...prev };
          for (const e of entries.slice(0, 3)) {
            next[e.courseId.toUpperCase()] = true;
          }
          return next;
        });
      }
      return addedCount;
    },
    [updateActivePlan, classesByCourse, catalogById, classById]
  );

  function handleAddFromSearch(courseIdRaw?: string) {
    const raw = (courseIdRaw ?? searchText).trim();
    if (!raw) return;

    // Bulk paste detection
    const bulkCodes = parseBulkCourseCodes(raw);
    if (bulkCodes.length > 1) {
      const added = addCoursesByEntries(
        bulkCodes.map((cid) => ({ courseId: cid, nameVi: "", source: "search" })),
        false
      );
      showToast(`Đã thêm ${added}/${bulkCodes.length} mã học phần từ chuỗi dán`);
      setSearchText("");
      setSearchFocused(false);
      return;
    }

    const code = (bulkCodes[0] ?? raw).toUpperCase();
    const matched =
      courseSummaryList.find((c) => c.courseId === code) ?? searchSuggestions[0];
    if (!matched) {
      showToast(
        `Không tìm thấy "${raw}". Bạn có thể bấm "+ Tự thêm môn" để nhập thủ công.`,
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
      setExpandedCourses((prev) => ({ ...prev, [matched.courseId]: true }));
      showToast(`Đã thêm học phần ${matched.courseId}`);
    } else {
      showToast(`${matched.courseId} đã có trong danh sách`, "warn");
    }
    setSearchText("");
    setSearchFocused(false);
  }

  function handleImportFromRoadmap() {
    if (!loadedCurriculum || !selectedRoadmapSem) return;
    const userMap = savedRoadmaps[loadedCurriculum.programCode.toUpperCase()] ?? null;
    const extracted = extractCoursesFromRoadmapStorage(
      loadedCurriculum,
      userMap,
      selectedRoadmapSem
    );
    if (extracted.courses.length === 0) {
      showToast("Không có học phần nào trong kỳ đã chọn", "warn");
      return;
    }

    const entries = extracted.courses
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

    const missingInCsv = entries.filter(
      (e) => (classesByCourse[e.courseId]?.length ?? 0) === 0
    );

    const added = addCoursesByEntries(entries, importMode === "replace");
    updateActivePlan((plan) => ({
      ...plan,
      linkedProgramCode: loadedCurriculum.programCode,
      linkedSemester: selectedRoadmapSem,
    }));

    const sourceLabel =
      extracted.source === "local_roadmap"
        ? "lộ trình đã lưu trên máy"
        : "CTĐT gốc";
    showToast(
      `Đã nạp ${added} môn từ ${sourceLabel} (${loadedCurriculum.programCode})${
        missingInCsv.length > 0
          ? ` · ${missingInCsv.length} môn chưa mở lớp CSV`
          : ""
      }`
    );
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
    updateActivePlan((plan) => {
      const isSelected = plan.selectedClassIds.includes(cls.classId);
      if (isSelected) {
        return {
          ...plan,
          selectedClassIds: plan.selectedClassIds.filter((id) => id !== cls.classId),
          pinnedClassIds: plan.pinnedClassIds.filter((id) => id !== cls.classId),
        };
      }

      // Smart replacement: selecting a class replaces another of the same component group
      const ct = cls.classType.toUpperCase().trim();
      const nextSelected = plan.selectedClassIds.filter((id) => {
        const existing = classById.get(id);
        if (!existing || existing.courseId !== cls.courseId) return true;
        const exCt = existing.classType.toUpperCase().trim();

        // Picking a BT child keeps its parent LT, replaces other BT/LT+BT
        if (cls.companionClassId) {
          if (existing.classId === cls.companionClassId) return true;
          if (exCt === "TN") return true;
          return false;
        }
        // Picking a TN only replaces other TN of same course
        if (ct === "TN") {
          return exCt !== "TN";
        }
        // Picking LT+BT or standalone LT replaces old LT/LT+BT/BT of same course, keeps TN
        if (ct === "LT+BT" || ct === "LT") {
          if (exCt === "TN") return true;
          // If picking an LT parent, keep its own child BT if already picked
          if (existing.companionClassId === cls.classId) return true;
          return false;
        }
        return existing.classId !== cls.classId;
      });

      // Auto-add parent LT if user picked a child BT and parent isn't selected yet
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
    setExpandedCourses((prev) => ({ ...prev, [entry.courseId]: true }));
    showToast(`Đã thêm lớp tùy chỉnh ${customCls.classId} (${entry.courseId})`);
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
      const cached = await saveUploadedDatasetToCache({
        fileName: file.name,
        uploadedAt: new Date().toISOString(),
        dataset: parsed,
      });
      showToast(
        `Đã nạp ${parsed.meta.totalClasses} lớp từ "${file.name}"${
          cached ? " (đã lưu trình duyệt)" : ""
        }`
      );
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
        showToast(`Đã nhập phương án "${cloned.name}"`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Lỗi đọc file JSON",
          "err"
        );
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
        rows.push([
          cls.classId,
          cls.companionClassId ?? "",
          cls.courseId,
          cls.courseNameVi,
          cls.classType,
          "",
          "",
          "",
          "",
          cls.note,
        ]);
      } else {
        for (const s of cls.sessions) {
          rows.push([
            cls.classId,
            cls.companionClassId ?? "",
            cls.courseId,
            cls.courseNameVi,
            cls.classType,
            String(s.dayOfWeek),
            s.timeRange,
            s.weeksRaw,
            s.room,
            cls.note,
          ]);
        }
      }
    }
    const csv = "\uFEFF" + rows.map((r) => r.map(escape).join(",")).join("\n");
    downloadBlob(
      csv,
      `HUST_TKB_${activePlan?.termCode || "20262"}.csv`,
      "text/csv;charset=utf-8"
    );
    showToast("Đã xuất file CSV thời khóa biểu");
  }

  function handleExportIcs() {
    if (selectedClasses.length === 0) {
      showToast("Chưa có lớp nào để xuất lịch .ics", "warn");
      return;
    }
    const ics = exportTimetableToIcs(selectedClasses);
    downloadBlob(
      ics,
      `HUST_TKB_${activePlan?.termCode || "20262"}.ics`,
      "text/calendar;charset=utf-8"
    );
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
      showToast("Đã xóa sạch môn trong phương án hiện tại");
      return;
    }
    const remaining = plans.filter((p) => p.id !== id);
    setPlans(remaining);
    if (activePlanId === id) {
      setActivePlanId(remaining[0].id);
    }
  }

  const displayMeta = dataset?.meta ?? initialMeta;
  const savedCodesCount = Object.keys(savedRoadmaps).length;

  return (
    <div className="space-y-4">
      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed right-4 bottom-20 z-50 flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-xl lg:bottom-5 ${
            toast.tone === "err"
              ? "bg-rose-700"
              : toast.tone === "warn"
                ? "bg-amber-600"
                : "bg-slate-900"
          }`}
        >
          {toast.tone === "err" || toast.tone === "warn" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Top Toolbar: Dataset Info + Upload CSV + Saved Plans */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-3 py-1.5 text-xs font-bold text-white shadow-xs">
              <CalendarClock className="h-4 w-4" />
              <span>TKB Kỳ {displayMeta.term}</span>
            </span>
            <div className="text-xs text-slate-600">
              {loadingDataset ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c8102e]" />
                  Đang nạp {displayMeta.totalClasses.toLocaleString("vi-VN")} lớp học...
                </span>
              ) : datasetSource === "uploaded" ? (
                <span>
                  Nguồn tùy chỉnh: <strong className="text-slate-900">{uploadedFileName}</strong>{" "}
                  ({displayMeta.totalClasses.toLocaleString("vi-VN")} lớp ·{" "}
                  {displayMeta.totalCourses.toLocaleString("vi-VN")} môn)
                </span>
              ) : (
                <span>
                  Cập nhật <strong>{displayMeta.updatedAt || "mới nhất"}</strong> ·{" "}
                  <strong className="tabular-nums">
                    {displayMeta.totalClasses.toLocaleString("vi-VN")}
                  </strong>{" "}
                  mã lớp ·{" "}
                  <strong className="tabular-nums">
                    {displayMeta.totalCourses.toLocaleString("vi-VN")}
                  </strong>{" "}
                  học phần
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Tải CSV TKB khác</span>
            </button>
            {datasetSource === "uploaded" && (
              <button
                type="button"
                onClick={handleRestoreDefaultDataset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Về TKB 2026.2 gốc</span>
              </button>
            )}
            <button
              type="button"
              disabled={activeCourses.length === 0}
              onClick={() => setAutoModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#c8102e] disabled:opacity-45"
            >
              <Wand2 className="h-3.5 w-3.5" />
              <span>Tự động gợi ý TKB</span>
            </button>
          </div>
        </div>

        {/* Saved Plans Strip */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Phương án:
          </span>
          {plans.map((p) => {
            const active = p.id === activePlan?.id;
            return (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#c8102e] bg-rose-50 text-[#c8102e]"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActivePlanId(p.id)}
                  className="max-w-[140px] truncate"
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
                    className="ml-0.5 rounded p-0.5 text-slate-400 hover:text-rose-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={handleCreatePlan}
            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-[#c8102e] hover:text-[#c8102e]"
          >
            <Plus className="h-3 w-3" />
            <span>Mới</span>
          </button>
          <button
            type="button"
            onClick={handleDuplicatePlan}
            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            Nhân bản
          </button>
        </div>

        {datasetError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Lỗi tải dữ liệu TKB: {datasetError}</span>
          </div>
        )}
      </div>

      {/* Block 1: Import from Curriculum & localStorage Personal Roadmap */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <button
          type="button"
          onClick={() => setRoadmapExpanded((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 bg-gradient-to-r from-rose-50/80 via-white to-slate-50 px-4 py-3 text-left transition-colors hover:bg-rose-50/60"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#c8102e]/10 text-[#c8102e]">
              <FolderOpen className="h-4 w-4" />
            </span>
            <span className="text-xs font-bold text-slate-900 sm:text-sm">
              Nạp môn từ CTĐT &amp; Lộ trình cá nhân (trên trình duyệt)
            </span>
            {savedCodesCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                <Sparkles className="h-3 w-3" />
                Tìm thấy {savedCodesCount} ngành đã lưu trên máy
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600">
                Chọn bất kỳ 1/77 ngành HUST
              </span>
            )}
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${
              roadmapExpanded ? "rotate-180" : ""
            }`}
          />
        </button>

        {roadmapExpanded && (
          <div className="border-t border-slate-100 p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
              {/* Program Selector */}
              <div className="md:col-span-5">
                <label
                  htmlFor="tt-program-select"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Ngành / Chương trình đào tạo
                </label>
                <select
                  id="tt-program-select"
                  value={selectedProgramCode}
                  onChange={(e) => setSelectedProgramCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none sm:text-sm"
                >
                  <option value="">-- Chọn ngành để nạp môn theo kỳ --</option>
                  {sortedPrograms.map((p) => {
                    const hasSaved = Boolean(savedRoadmaps[p.programCode.toUpperCase()]);
                    return (
                      <option key={p.programCode} value={p.programCode}>
                        {hasSaved ? "★ [Đã lưu lộ trình] " : ""}
                        {p.programCode} — {p.nameVi}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Semester Selector */}
              <div className="md:col-span-4">
                <label
                  htmlFor="tt-sem-select"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Kỳ học cần xếp TKB
                </label>
                <select
                  id="tt-sem-select"
                  disabled={!loadedCurriculum || loadingCurriculum}
                  value={selectedRoadmapSem}
                  onChange={(e) => setSelectedRoadmapSem(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 sm:text-sm"
                >
                  {!selectedProgramCode && <option value="">Chọn ngành trước</option>}
                  {loadingCurriculum && <option value="">Đang tải CTĐT...</option>}
                  {roadmapSemOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.count} môn · {opt.credits} TC)
                    </option>
                  ))}
                </select>
              </div>

              {/* Action Button */}
              <div className="flex items-center gap-2 md:col-span-3">
                <button
                  type="button"
                  disabled={!loadedCurriculum || !selectedRoadmapSem || loadingCurriculum}
                  onClick={handleImportFromRoadmap}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#c8102e] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#9e0b22] disabled:opacity-45 sm:text-sm"
                >
                  <Plus className="h-4 w-4" />
                  <span>Nạp môn kỳ này</span>
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="import-mode"
                    checked={importMode === "append"}
                    onChange={() => setImportMode("append")}
                    className="accent-[#c8102e]"
                  />
                  <span>Cộng thêm vào danh sách hiện tại</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="import-mode"
                    checked={importMode === "replace"}
                    onChange={() => setImportMode("replace")}
                    className="accent-[#c8102e]"
                  />
                  <span>Thay thế toàn bộ</span>
                </label>
              </div>

              {selectedProgramCode && (
                <div className="flex items-center gap-2">
                  <span>
                    {savedRoadmaps[selectedProgramCode.toUpperCase()]
                      ? "Đang đồng bộ theo kỳ bạn đã sắp xếp trong Lộ trình cá nhân."
                      : "Chưa có tùy chỉnh trên máy — đang dùng phân kỳ gốc của CTĐT."}
                  </span>
                  <Link
                    href={`/nganh/${selectedProgramCode}/lo-trinh`}
                    className="font-semibold text-[#c8102e] underline decoration-dotted underline-offset-2 hover:text-[#9e0b22]"
                  >
                    Mở Lộ trình {selectedProgramCode} →
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Mobile Segmented Tabs (< 1024px) */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 lg:hidden">
        {(
          [
            ["courses", `1. Môn (${activeCourses.length})`],
            ["grid", `2. Lịch${conflicts.length > 0 ? ` (!${conflicts.length})` : ""}`],
            ["codes", `3. Mã lớp (${selectedClasses.length})`],
          ] as const
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`rounded-lg px-2 py-2 text-xs font-bold transition-colors ${
              mobileTab === tab
                ? "bg-white text-[#c8102e] shadow-xs"
                : "text-slate-600"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN: Course Search + Course Accordions */}
        <section
          className={`space-y-3 lg:col-span-5 xl:col-span-4 ${
            mobileTab === "courses" ? "block" : "hidden lg:block"
          }`}
        >
          {/* Search & Bulk Paste + Add Custom */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
            <div ref={searchBoxRef} className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSearchHighlightIdx((i) =>
                      Math.min(searchSuggestions.length - 1, i + 1)
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSearchHighlightIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const picked = searchSuggestions[searchHighlightIdx];
                    handleAddFromSearch(
                      parseBulkCourseCodes(searchText).length > 1
                        ? searchText
                        : picked?.courseId ?? searchText
                    );
                  } else if (e.key === "Escape") {
                    setSearchFocused(false);
                  }
                }}
                placeholder="Tìm mã HP, tên môn hoặc dán nhiều mã (IT3011, IT3080...)"
                aria-label="Tìm hoặc dán mã học phần"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-16 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#c8102e] focus:bg-white focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none sm:text-sm"
              />
              <button
                type="button"
                onClick={() => handleAddFromSearch()}
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-lg bg-[#c8102e] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#9e0b22]"
              >
                Thêm
              </button>

              {searchFocused && searchSuggestions.length > 0 && (
                <ul
                  role="listbox"
                  className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
                >
                  {searchSuggestions.map((s, idx) => (
                    <li key={s.courseId}>
                      <button
                        type="button"
                        onClick={() => handleAddFromSearch(s.courseId)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs ${
                          idx === searchHighlightIdx
                            ? "bg-rose-50 text-[#c8102e]"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-slate-900">
                            {s.courseId}
                          </span>
                          <span className="ml-1.5 truncate">{s.nameVi}</span>
                        </div>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            s.inTimetable
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {s.inTimetable ? `${s.classCount} lớp` : "Chưa mở TKB"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setCustomPrefill(null);
                  setCustomModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[#c8102e]/50 bg-rose-50/50 px-2.5 py-1.5 text-xs font-semibold text-[#c8102e] hover:bg-rose-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tự thêm môn / lớp ngoài dữ liệu</span>
              </button>

              {activeCourses.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("Xóa toàn bộ môn và lớp trong phương án hiện tại?")) {
                      updateActivePlan((p) => ({
                        ...p,
                        courses: [],
                        selectedClassIds: [],
                        pinnedClassIds: [],
                      }));
                    }
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-rose-700"
                >
                  Xóa hết môn
                </button>
              )}
            </div>

            {/* Filters for class list */}
            <div className="space-y-2 border-t border-slate-100 pt-2.5">
              <div className="flex items-center gap-2">
                <label htmlFor="tt-prog-filter" className="shrink-0 text-[11px] font-semibold text-slate-500">
                  Hệ lớp:
                </label>
                <select
                  id="tt-prog-filter"
                  value={programGroupFilter}
                  onChange={(e) => setProgramGroupFilter(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 focus:border-[#c8102e] focus:outline-none"
                >
                  <option value="ALL">Tất cả hệ</option>
                  {allProgramTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={hideConflicts}
                    onChange={(e) => setHideConflicts(e.target.checked)}
                    className="accent-[#c8102e]"
                  />
                  <span>Ẩn lớp trùng lịch</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={hideFullOrClosed}
                    onChange={(e) => setHideFullOrClosed(e.target.checked)}
                    className="accent-[#c8102e]"
                  />
                  <span>Ẩn lớp đầy / hủy / kết thúc</span>
                </label>
              </div>
            </div>
          </div>

          {/* Course Accordions */}
          {activeCourses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Calendar className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-2 text-sm font-bold text-slate-700">
                Chưa có học phần nào
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Chọn <strong>Ngành &amp; Kỳ</strong> ở thanh phía trên để nạp tự động từ lộ trình
                cá nhân, hoặc gõ / dán mã HP vào ô tìm kiếm.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 lg:max-h-[calc(100vh-140px)] lg:overflow-y-auto lg:pr-1">
              {activeCourses.map((course) => {
                const allClasses = classesByCourse[course.courseId] ?? [];
                const selectedForCourse = selectedClasses.filter(
                  (c) => c.courseId === course.courseId
                );
                const req = getRequiredComponentsStatus(
                  course.courseId,
                  selectedForCourse,
                  allClasses
                );
                const color = getCourseColor(course.colorIndex);
                const isOpen = Boolean(expandedCourses[course.courseId]);

                // Apply class filters (always keep already-selected classes visible)
                const selectedIdSet = new Set(selectedForCourse.map((c) => c.classId));
                const filteredClasses = allClasses.filter((cls) => {
                  if (selectedIdSet.has(cls.classId) || cls.isCustom) return true;
                  if (
                    programGroupFilter !== "ALL" &&
                    cls.programGroup.toUpperCase() !== programGroupFilter.toUpperCase()
                  ) {
                    return false;
                  }
                  if (hideFullOrClosed) {
                    const st = cls.status.toLowerCase();
                    if (st.includes("huỷ") || st.includes("hủy") || st.includes("kết thúc")) {
                      return false;
                    }
                    if (
                      cls.maxCapacity !== null &&
                      cls.maxCapacity > 0 &&
                      cls.registeredCount !== null &&
                      cls.registeredCount >= cls.maxCapacity
                    ) {
                      return false;
                    }
                  }
                  if (hideConflicts) {
                    const conf = wouldClassConflict(cls, selectedClasses, course.courseId);
                    if (conf.length > 0) return false;
                  }
                  return true;
                });

                const structure = analyzeCourseClassStructure(filteredClasses);

                return (
                  <div
                    key={course.courseId}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                  >
                    {/* Accordion Header */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedCourses((prev) => ({
                          ...prev,
                          [course.courseId]: !prev[course.courseId],
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedCourses((prev) => ({
                            ...prev,
                            [course.courseId]: !prev[course.courseId],
                          }));
                        }
                      }}
                      className="flex cursor-pointer items-start justify-between gap-2 p-3 hover:bg-slate-50/80"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={`mt-1 h-3 w-3 shrink-0 rounded-full ${color.dot}`}
                          title="Màu trên lưới TKB"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {course.courseId}
                            </span>
                            {course.creditInfo && (
                              <span className="font-mono text-[10px] text-slate-400">
                                {course.creditInfo}
                              </span>
                            )}
                            {course.isCustom && (
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-indigo-700">
                                Tự thêm
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs font-semibold text-slate-700">
                            {course.nameVi}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                req.status === "complete"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : req.status === "empty"
                                    ? "bg-slate-100 text-slate-600"
                                    : "bg-amber-50 text-amber-800"
                              }`}
                            >
                              {req.status === "complete" && <Check className="h-2.5 w-2.5" />}
                              {req.status !== "complete" && req.status !== "empty" && (
                                <AlertTriangle className="h-2.5 w-2.5" />
                              )}
                              <span>{req.message}</span>
                            </span>
                            {allClasses.length === 0 && (
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                Chưa có lớp CSV
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          title="Đổi màu môn"
                          aria-label={`Đổi màu môn ${course.courseId}`}
                          onClick={() => cycleCourseColor(course.courseId)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Palette className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Thêm lớp thủ công cho môn này"
                          aria-label={`Thêm lớp thủ công cho ${course.courseId}`}
                          onClick={() => {
                            setCustomPrefill({
                              courseId: course.courseId,
                              courseNameVi: course.nameVi,
                              credits:
                                course.credits ??
                                extractCreditsFromCreditInfo(course.creditInfo || ""),
                            });
                            setCustomModalOpen(true);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-[#c8102e]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Xóa môn khỏi danh sách"
                          aria-label={`Xóa môn ${course.courseId}`}
                          onClick={() => removeCourse(course.courseId)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Mở rộng danh sách lớp"
                          onClick={() =>
                            setExpandedCourses((prev) => ({
                              ...prev,
                              [course.courseId]: !prev[course.courseId],
                            }))
                          }
                          className="rounded p-1 text-slate-500"
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${
                              isOpen ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Class List */}
                    {isOpen && (
                      <div className="space-y-2.5 border-t border-slate-100 bg-slate-50/50 p-2.5">
                        {filteredClasses.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-3 text-center text-xs text-slate-500">
                            <p>
                              {allClasses.length === 0
                                ? "Môn này chưa có lớp mở trong file CSV hiện tại."
                                : `Có ${allClasses.length} lớp nhưng bị ẩn bởi bộ lọc hiện tại.`}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                if (allClasses.length === 0) {
                                  setCustomPrefill({
                                    courseId: course.courseId,
                                    courseNameVi: course.nameVi,
                                    credits:
                                      course.credits ??
                                      extractCreditsFromCreditInfo(course.creditInfo || ""),
                                  });
                                  setCustomModalOpen(true);
                                } else {
                                  setProgramGroupFilter("ALL");
                                  setHideConflicts(false);
                                  setHideFullOrClosed(false);
                                }
                              }}
                              className="mt-1.5 font-semibold text-[#c8102e] underline"
                            >
                              {allClasses.length === 0
                                ? "+ Tự tạo lịch lớp thủ công"
                                : "Hiện tất cả lớp"}
                            </button>
                          </div>
                        ) : (
                          <>
                            {/* LT Parent + companion BT groups */}
                            {structure.ltParents.map((parent) => (
                              <div
                                key={parent.classId}
                                className="space-y-1.5 rounded-xl border border-slate-200/80 bg-white p-2"
                              >
                                <ClassOptionRow
                                  cls={parent}
                                  selected={selectedIdSet.has(parent.classId)}
                                  pinned={pinnedSet.has(parent.classId)}
                                  conflicts={wouldClassConflict(
                                    parent,
                                    selectedClasses,
                                    course.courseId
                                  )}
                                  onToggle={() => toggleSelectClass(parent)}
                                  onHoverStart={() => setHoveredClass(parent)}
                                  onHoverEnd={() => setHoveredClass(null)}
                                />
                                <div className="ml-3 space-y-1 border-l-2 border-slate-200 pl-2">
                                  {(structure.childrenByParentId[parent.classId] ?? []).map(
                                    (child) => (
                                      <ClassOptionRow
                                        key={child.classId}
                                        cls={child}
                                        selected={selectedIdSet.has(child.classId)}
                                        pinned={pinnedSet.has(child.classId)}
                                        conflicts={wouldClassConflict(
                                          child,
                                          selectedClasses,
                                          course.courseId
                                        )}
                                        onToggle={() => toggleSelectClass(child)}
                                        onHoverStart={() => setHoveredClass(child)}
                                        onHoverEnd={() => setHoveredClass(null)}
                                        compact
                                      />
                                    )
                                  )}
                                </div>
                              </div>
                            ))}

                            {/* Standalone LT+BT / LT */}
                            {structure.standaloneLectureClasses.length > 0 && (
                              <div className="space-y-1.5">
                                {structure.ltParents.length > 0 && (
                                  <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Lớp LT+BT / Độc lập
                                  </p>
                                )}
                                {structure.standaloneLectureClasses.map((cls) => (
                                  <ClassOptionRow
                                    key={cls.classId}
                                    cls={cls}
                                    selected={selectedIdSet.has(cls.classId)}
                                    pinned={pinnedSet.has(cls.classId)}
                                    conflicts={wouldClassConflict(
                                      cls,
                                      selectedClasses,
                                      course.courseId
                                    )}
                                    onToggle={() => toggleSelectClass(cls)}
                                    onHoverStart={() => setHoveredClass(cls)}
                                    onHoverEnd={() => setHoveredClass(null)}
                                  />
                                ))}
                              </div>
                            )}

                            {/* Lab TN */}
                            {structure.labClasses.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-violet-600">
                                  Lớp Thí nghiệm (TN) — {structure.labClasses.length} lớp
                                </p>
                                {structure.labClasses.map((cls) => (
                                  <ClassOptionRow
                                    key={cls.classId}
                                    cls={cls}
                                    selected={selectedIdSet.has(cls.classId)}
                                    pinned={pinnedSet.has(cls.classId)}
                                    conflicts={wouldClassConflict(
                                      cls,
                                      selectedClasses
                                    )}
                                    onToggle={() => toggleSelectClass(cls)}
                                    onHoverStart={() => setHoveredClass(cls)}
                                    onHoverEnd={() => setHoveredClass(null)}
                                  />
                                ))}
                              </div>
                            )}

                            {/* Other (ĐA, TT, ĐATN, orphan BT/TH) */}
                            {structure.otherClasses.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Lớp khác (ĐA / TT / TH / BT)
                                </p>
                                {structure.otherClasses.map((cls) => (
                                  <ClassOptionRow
                                    key={cls.classId}
                                    cls={cls}
                                    selected={selectedIdSet.has(cls.classId)}
                                    pinned={pinnedSet.has(cls.classId)}
                                    conflicts={wouldClassConflict(
                                      cls,
                                      selectedClasses
                                    )}
                                    onToggle={() => toggleSelectClass(cls)}
                                    onHoverStart={() => setHoveredClass(cls)}
                                    onHoverEnd={() => setHoveredClass(null)}
                                  />
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Weekly Grid / Table + Summary & Registration Codes */}
        <section
          className={`space-y-3 lg:col-span-7 xl:col-span-8 ${
            mobileTab !== "courses" ? "block" : "hidden lg:block"
          }`}
        >
          {/* Grid View Controls & Conflict Banner */}
          <div
            className={`space-y-3 ${
              mobileTab === "codes" ? "hidden lg:block" : "block"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="tt-week-filter"
                  className="text-xs font-semibold text-slate-600"
                >
                  Xem tuần:
                </label>
                <select
                  id="tt-week-filter"
                  value={selectedWeek}
                  onChange={(e) =>
                    setSelectedWeek(
                      e.target.value === "all" ? "all" : Number(e.target.value)
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-[#c8102e] focus:outline-none"
                >
                  <option value="all">Tất cả các tuần (Tổng quan)</option>
                  {weekOptions.map((w) => (
                    <option key={w} value={w}>
                      Tuần {w}
                    </option>
                  ))}
                </select>
                {selectedWeek !== "all" && (
                  <button
                    type="button"
                    onClick={() => setSelectedWeek("all")}
                    className="text-[11px] font-semibold text-[#c8102e] hover:underline"
                  >
                    Hiện tất cả
                  </button>
                )}
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                    viewMode === "grid"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Lưới tuần</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                    viewMode === "table"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600"
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>Bảng chi tiết</span>
                </button>
              </div>
            </div>

            {/* Live Conflict Warning */}
            {conflicts.length > 0 && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900"
              >
                <div className="flex items-center gap-2 font-bold text-rose-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Phát hiện {conflicts.length} cặp buổi học trùng lịch thực tế</span>
                </div>
                <ul className="mt-1.5 space-y-1 pl-6 list-disc">
                  {conflicts.slice(0, 6).map((cf, i) => (
                    <li key={i}>
                      <strong>{cf.courseIdA}</strong> (#{cf.classIdA}) trùng{" "}
                      <strong>{cf.courseIdB}</strong> (#{cf.classIdB}) vào{" "}
                      <strong>{formatDayLabel(cf.dayOfWeek)}</strong> ({cf.overlapTimeLabel}), tuần{" "}
                      <span className="font-mono font-semibold">
                        {cf.overlapWeeks.join(", ")}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Main View: Weekly Grid or Detail Table */}
            {viewMode === "grid" ? (
              <WeeklyGrid
                selectedClasses={selectedClasses}
                hoveredClass={hoveredClass}
                conflicts={conflicts}
                selectedWeek={selectedWeek}
                colorIndexByCourse={colorIndexByCourse}
                pinnedClassIds={pinnedSet}
                copiedClassId={copiedClassId}
                onSelectEvent={(cls) => setActiveEventClass(cls)}
                onCopyClassId={handleCopyClassId}
                onRemoveClass={(id) => toggleSelectClass(classById.get(id)!)}
                onTogglePin={togglePinClass}
              />
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Mã lớp</th>
                      <th className="px-3 py-2.5">Học phần</th>
                      <th className="px-3 py-2.5">Loại</th>
                      <th className="px-3 py-2.5">Lịch học</th>
                      <th className="px-3 py-2.5">Phòng</th>
                      <th className="px-3 py-2.5">Tuần</th>
                      <th className="px-3 py-2.5">Ghi chú</th>
                      <th className="px-3 py-2.5 text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedClasses.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                          Chưa chọn mã lớp nào.
                        </td>
                      </tr>
                    ) : (
                      selectedClasses.map((cls) => (
                        <tr key={cls.classId} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-mono font-bold text-[#c8102e]">
                            {cls.classId}
                            {cls.companionClassId && (
                              <div className="text-[10px] font-normal text-slate-500">
                                Kèm: {cls.companionClassId}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="font-mono font-bold text-slate-900">
                              {cls.courseId}
                            </span>
                            <div className="text-slate-600">{cls.courseNameVi}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                              {cls.classType}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-700">
                            {cls.sessions.length === 0 ? (
                              <span className="font-sans italic text-slate-400">
                                Không lịch cố định
                              </span>
                            ) : (
                              cls.sessions.map((s, idx) => (
                                <div key={idx}>
                                  {formatShortDayLabel(s.dayOfWeek)}{" "}
                                  {formatMinutesToClock(s.startMinutes)}–
                                  {formatMinutesToClock(s.endMinutes)}
                                </div>
                              ))
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-700">
                            {cls.sessions.map((s, idx) => (
                              <div key={idx}>{s.room || "—"}</div>
                            ))}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">
                            {cls.sessions.map((s, idx) => (
                              <div key={idx}>{s.weeksRaw}</div>
                            ))}
                          </td>
                          <td className="max-w-[160px] px-3 py-2.5 text-[11px] text-slate-500">
                            {cls.note || "—"}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => toggleSelectClass(cls)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Unscheduled classes note (ĐA, TT, ĐATN...) */}
            {summaryStats.unscheduled.length > 0 && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
                <strong>Học phần không cố định giờ trên lưới ({summaryStats.unscheduled.length}):</strong>{" "}
                {summaryStats.unscheduled
                  .map((c) => `${c.courseId} (#${c.classId} ${c.classType})`)
                  .join(", ")}
              </div>
            )}
          </div>

          {/* Summary & Copy Registration Codes Panel */}
          <div
            className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3.5 ${
              mobileTab === "codes" ? "block" : "hidden lg:block"
            }`}
          >
            {/* Metric Row */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Môn / Mã lớp</p>
                <p className="mt-0.5 tabular-nums text-base font-bold text-slate-900">
                  {activeCourses.length} môn · {selectedClasses.length} lớp
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Khối lượng</p>
                <p className="mt-0.5 tabular-nums text-base font-bold text-slate-900">
                  {summaryStats.totalCredits} TC{" "}
                  <span className="text-xs font-semibold text-[#c8102e]">
                    ({summaryStats.totalTchp.toFixed(1)} TCHP)
                  </span>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">Ngày đi học</p>
                <p className="mt-0.5 text-base font-bold text-slate-900">
                  {summaryStats.activeDays.length} ngày
                  {summaryStats.activeDays.length > 0 && (
                    <span className="ml-1 text-xs font-normal text-slate-500">
                      ({summaryStats.activeDays.map(formatShortDayLabel).join(", ")})
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3">
                <p className="text-[11px] font-semibold text-[#9e0b22]">Học phí tạm tính</p>
                <p className="mt-0.5 tabular-nums text-base font-bold text-[#c8102e]">
                  {summaryStats.estTuition !== null
                    ? formatVnd(summaryStats.estTuition)
                    : "Chọn ngành để tính"}
                </p>
              </div>
            </div>

            {/* Registration Codes Copy Box */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Danh sách Mã lớp ĐKHP ({selectedClasses.length})
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    aria-label="Kiểu phân tách khi copy"
                    value={copySeparator}
                    onChange={(e) =>
                      setCopySeparator(e.target.value as "newline" | "comma" | "space")
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                  >
                    <option value="newline">Xuống dòng (dán SIS)</option>
                    <option value="comma">Dấu phẩy</option>
                    <option value="space">Dấu cách</option>
                  </select>
                  <button
                    type="button"
                    disabled={selectedClasses.length === 0}
                    onClick={handleCopyAllCodes}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#c8102e] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#9e0b22] disabled:opacity-45"
                  >
                    {copiedAllCodes ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedAllCodes ? "Đã copy!" : "Copy tất cả mã lớp"}</span>
                  </button>
                </div>
              </div>

              {selectedClasses.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">
                  Chọn các lớp ở danh sách bên trái để mã lớp hiển thị tại đây.
                </p>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {selectedClasses.map((cls) => (
                    <button
                      key={cls.classId}
                      type="button"
                      onClick={() => handleCopyClassId(cls.classId)}
                      title={`Nhấn để copy ${cls.classId} (${cls.courseId} - ${cls.classType})`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800 hover:border-[#c8102e] hover:text-[#c8102e]"
                    >
                      <span>{cls.classId}</span>
                      <span className="font-sans text-[10px] font-medium text-slate-500">
                        {cls.courseId} ({cls.classType})
                      </span>
                      {copiedClassId === cls.classId && (
                        <Check className="h-3 w-3 text-emerald-600" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Export / Import Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportIcs}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>Tải lịch .ics (Google/Apple)</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Xuất CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Sao lưu JSON</span>
              </button>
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Nhập JSON</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Event Detail Modal (Click any block on grid) */}
      {activeEventClass && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chi tiết lớp ${activeEventClass.classId}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setActiveEventClass(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-lg bg-[#c8102e] px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {activeEventClass.courseId}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                    {activeEventClass.classType}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-600">
                    Mã lớp: {activeEventClass.classId}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">
                  {activeEventClass.courseNameVi}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setActiveEventClass(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-2 text-xs text-slate-700">
              {activeEventClass.companionClassId && (
                <p>
                  <strong>Lớp lý thuyết kèm:</strong>{" "}
                  <span className="font-mono font-bold">{activeEventClass.companionClassId}</span>
                </p>
              )}
              <p>
                <strong>Hệ đào tạo:</strong> {activeEventClass.programGroup || "—"} ·{" "}
                <strong>Trạng thái:</strong> {activeEventClass.status || "—"}
              </p>
              {activeEventClass.maxCapacity !== null && (
                <p>
                  <strong>Sĩ số:</strong> {activeEventClass.registeredCount ?? 0} /{" "}
                  {activeEventClass.maxCapacity}
                </p>
              )}
              {activeEventClass.note && (
                <p>
                  <strong>Ghi chú:</strong> {activeEventClass.note}
                </p>
              )}
              {activeEventClass.warningNote && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-amber-800">
                  <strong>Chú ý:</strong> {activeEventClass.warningNote}
                </p>
              )}
              <div className="rounded-xl bg-slate-50 p-2.5 space-y-1">
                <p className="font-bold text-slate-800">Lịch các buổi học:</p>
                {activeEventClass.sessions.map((s, idx) => (
                  <p key={idx} className="font-mono text-[11px] text-slate-700">
                    • {formatDayLabel(s.dayOfWeek)} · {formatMinutesToClock(s.startMinutes)}–
                    {formatMinutesToClock(s.endMinutes)} · Phòng {s.room || "—"} · Tuần {s.weeksRaw}
                  </p>
                ))}
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-500">Đổi màu môn:</p>
                <div className="flex flex-wrap gap-1.5">
                  {COURSE_PALETTE.map((pal, idx) => (
                    <button
                      key={pal.name}
                      type="button"
                      title={pal.name}
                      onClick={() => cycleCourseColor(activeEventClass.courseId, idx)}
                      className={`h-6 w-6 rounded-full ${pal.dot} ${
                        colorIndexByCourse[activeEventClass.courseId] === idx
                          ? "ring-2 ring-slate-900 ring-offset-2"
                          : ""
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => handleCopyClassId(activeEventClass.classId)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy mã lớp</span>
              </button>
              <button
                type="button"
                onClick={() => togglePinClass(activeEventClass.classId)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  pinnedSet.has(activeEventClass.classId)
                    ? "border-[#c8102e] bg-rose-50 text-[#c8102e]"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
                <span>{pinnedSet.has(activeEventClass.classId) ? "Bỏ ghim" : "Ghim"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleSelectClass(activeEventClass);
                  setActiveEventClass(null);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Gỡ lớp</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Class Modal */}
      <CustomClassModal
        open={customModalOpen}
        prefillCourse={customPrefill}
        onClose={() => setCustomModalOpen(false)}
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
          updateActivePlan((p) => ({
            ...p,
            selectedClassIds: Array.from(new Set(classIds)),
          }));
          showToast(`Đã áp dụng phương án gợi ý (${classIds.length} mã lớp)`);
        }}
      />
    </div>
  );
}

function ClassOptionRow({
  cls,
  selected,
  pinned,
  conflicts,
  onToggle,
  onHoverStart,
  onHoverEnd,
  compact = false,
}: {
  cls: TimetableClass;
  selected: boolean;
  pinned: boolean;
  conflicts: ReturnType<typeof wouldClassConflict>;
  onToggle: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  compact?: boolean;
}) {
  const isCanceled = cls.status.toLowerCase().includes("huỷ") || cls.status.toLowerCase().includes("hủy");
  const isClosed = cls.status.toLowerCase().includes("kết thúc");
  const isFull =
    cls.maxCapacity !== null &&
    cls.maxCapacity > 0 &&
    cls.registeredCount !== null &&
    cls.registeredCount >= cls.maxCapacity;
  const fillPct =
    cls.maxCapacity && cls.maxCapacity > 0 && cls.registeredCount !== null
      ? Math.min(100, Math.round((cls.registeredCount / cls.maxCapacity) * 100))
      : 0;

  return (
    <button
      type="button"
      onClick={onToggle}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      className={`w-full rounded-xl border p-2 text-left text-[11px] transition-all ${
        selected
          ? "border-[#c8102e] bg-rose-50/90 ring-1 ring-[#c8102e]"
          : conflicts.length > 0
            ? "border-amber-300 bg-amber-50/40 hover:border-amber-500"
            : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50"
      } ${isCanceled ? "opacity-55" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`font-mono text-xs font-bold ${
              selected ? "text-[#c8102e]" : "text-slate-900"
            }`}
          >
            {cls.classId}
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700">
            {cls.classType}
          </span>
          {cls.requiresLab && (
            <span className="rounded bg-violet-100 px-1 py-0.5 text-[9px] font-bold text-violet-700">
              Cần TN
            </span>
          )}
          {pinned && <Pin className="h-3 w-3 fill-[#c8102e] text-[#c8102e]" />}
          {cls.programGroup && !compact && (
            <span className="rounded bg-sky-50 px-1 py-0.5 text-[9px] font-semibold text-sky-700">
              {cls.programGroup}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {cls.maxCapacity !== null && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold tabular-nums ${
                isFull
                  ? "bg-rose-100 text-rose-700"
                  : fillPct >= 80
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {cls.registeredCount ?? 0}/{cls.maxCapacity}
            </span>
          )}
          {(isCanceled || isClosed) && (
            <span className="rounded bg-slate-200 px-1 py-0.5 text-[9px] font-bold text-slate-600">
              {cls.status}
            </span>
          )}
        </div>
      </div>

      {/* Sessions */}
      <div className="mt-1 space-y-0.5 text-[10.5px] text-slate-700">
        {cls.sessions.length === 0 ? (
          <p className="italic text-slate-400">Không có lịch cố định trên lưới</p>
        ) : (
          cls.sessions.map((s, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold text-slate-900">
                {formatShortDayLabel(s.dayOfWeek)} {formatMinutesToClock(s.startMinutes)}–
                {formatMinutesToClock(s.endMinutes)}
              </span>
              {s.room && <span className="font-semibold text-[#9e0b22]">{s.room}</span>}
              <span className="font-mono text-[9.5px] text-slate-500">T:{s.weeksRaw}</span>
            </div>
          ))
        )}
      </div>

      {/* Note & warnings */}
      {cls.note && (
        <p className="mt-1 truncate text-[10px] text-slate-500" title={cls.note}>
          {cls.note}
        </p>
      )}
      {cls.warningNote && (
        <p className="mt-0.5 text-[9.5px] font-medium text-amber-700">
          ⚠ {cls.warningNote}
        </p>
      )}
      {!selected && conflicts.length > 0 && (
        <p className="mt-1 text-[10px] font-semibold text-rose-700">
          ⚠ Trùng {conflicts[0].courseIdB === cls.courseId ? conflicts[0].courseIdA : conflicts[0].courseIdB}{" "}
          {formatShortDayLabel(conflicts[0].dayOfWeek)} {conflicts[0].overlapTimeLabel} (T:
          {conflicts[0].overlapWeeks.slice(0, 4).join(",")}
          {conflicts[0].overlapWeeks.length > 4 ? "…" : ""})
        </p>
      )}
    </button>
  );
}
