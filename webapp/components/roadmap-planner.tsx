"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  AlertCircle,
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  MapPin,
  RotateCcw,
  Settings2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import {
  CATEGORY_META,
  computeRoadmapStats,
  formatShortSemesterLabel,
  getAcademicRank,
  getDefaultStatusForNode,
  GRADE_OPTIONS,
  GRADE_SCALE,
  STATUS_OPTIONS,
  type CourseCategory,
  type RoadmapAppSettings,
  type RoadmapGrade,
  type RoadmapNode,
  type RoadmapStatus,
  type RoadmapUserData,
} from "@/lib/calculators/roadmap";
import { CourseDetailModal, type CourseModalBasicInfo } from "@/components/course-detail-modal";
import type { CourseRoadmapMeta } from "@/lib/data/hust-data";
import { formatVnd } from "@/lib/formatters";
import type { ProgramCurriculum } from "@/types/hust";

interface RoadmapPlannerProps {
  curriculum: ProgramCurriculum;
  tiers: string[];
  nodes: RoadmapNode[];
  edges: Array<[string, string]>;
  courseMeta: Record<string, CourseRoadmapMeta>;
}

interface DrawnEdge {
  key: string;
  d: string;
  kind: "incoming" | "outgoing" | "faint";
}

function getStorageKey(programCode: string): string {
  return `hust_helper_roadmap_${programCode.toUpperCase()}_v1`;
}

function getSettingsKey(programCode: string): string {
  return `hust_helper_roadmap_settings_${programCode.toUpperCase()}_v1`;
}

export function RoadmapPlanner({
  curriculum,
  tiers,
  nodes,
  edges,
  courseMeta,
}: RoadmapPlannerProps) {
  const storageKey = getStorageKey(curriculum.programCode);
  const settingsKey = getSettingsKey(curriculum.programCode);

  const [userData, setUserData] = useState<RoadmapUserData>({});
  const [appSettings, setAppSettings] = useState<RoadmapAppSettings>({
    arrowMode: "hover",
  });
  const [hydrated, setHydrated] = useState(false);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [apiCourseDetail, setApiCourseDetail] = useState<CourseModalBasicInfo | null>(null);

  const [formSem, setFormSem] = useState<string>("");
  const [formStatus, setFormStatus] = useState<RoadmapStatus>(0);
  const [formGrade, setFormGrade] = useState<RoadmapGrade>("");

  const [toast, setToast] = useState<string | null>(null);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [drawnEdges, setDrawnEdges] = useState<DrawnEdge[]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const rawUser = window.localStorage.getItem(storageKey);
        if (rawUser) {
          const parsed = JSON.parse(rawUser);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            setUserData(parsed as RoadmapUserData);
          }
        }
        const rawSettings = window.localStorage.getItem(settingsKey);
        if (rawSettings) {
          const parsed = JSON.parse(rawSettings);
          if (
            parsed &&
            (parsed.arrowMode === "hover" || parsed.arrowMode === "all")
          ) {
            setAppSettings({ arrowMode: parsed.arrowMode });
          }
        }
      } catch {
        // Ignore malformed storage
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      active = false;
    };
  }, [storageKey, settingsKey]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(userData));
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, storageKey, userData]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(settingsKey, JSON.stringify(appSettings));
    } catch {
      // Ignore
    }
  }, [hydrated, settingsKey, appSettings]);

  const nodeById = useMemo(() => {
    const map = new Map<string, RoadmapNode>();
    for (const n of nodes) map.set(n.id, n);
    return map;
  }, [nodes]);

  const { predsOf, succsOf } = useMemo(() => {
    const preds = new Map<string, string[]>();
    const succs = new Map<string, string[]>();
    for (const [u, v] of edges) {
      const sList = succs.get(u);
      if (sList) sList.push(v);
      else succs.set(u, [v]);

      const pList = preds.get(v);
      if (pList) pList.push(u);
      else preds.set(v, [u]);
    }
    return { predsOf: preds, succsOf: succs };
  }, [edges]);

  const getEffectiveSemester = useCallback(
    (node: RoadmapNode) => userData[node.id]?.semester || node.defaultSemester,
    [userData]
  );

  const getStatus = useCallback(
    (node: RoadmapNode): RoadmapStatus => {
      const st = userData[node.id]?.status;
      return st !== undefined ? st : getDefaultStatusForNode(node);
    },
    [userData]
  );

  const getGrade = useCallback(
    (node: RoadmapNode): RoadmapGrade => userData[node.id]?.grade ?? "",
    [userData]
  );

  const stats = useMemo(
    () => computeRoadmapStats(nodes, userData),
    [nodes, userData]
  );

  const semesterColumns = useMemo(() => {
    const buckets = new Map<string, RoadmapNode[]>();
    for (const t of tiers) buckets.set(t, []);

    for (const n of nodes) {
      const eff = getEffectiveSemester(n);
      const list = buckets.get(eff);
      if (list) list.push(n);
      else buckets.set(eff, [n]);
    }

    return Array.from(buckets.keys())
      .map((tierTitle) => {
        const list = buckets.get(tierTitle) ?? [];
        if (
          list.length === 0 &&
          (tierTitle === "Kỳ Hè" || tierTitle === "Chưa xếp kỳ")
        ) {
          return null;
        }

        const active: RoadmapNode[] = [];
        const ignored: RoadmapNode[] = [];
        let sumTC = 0;
        let sumTCHP = 0;
        let sumTuition = 0;
        let mandTC = 0;
        let optTC = 0;
        let semGradePoints = 0;
        let semGradedTC = 0;

        for (const n of list) {
          const st = getStatus(n);
          const grade = getGrade(n);
          if (st === 3) {
            ignored.push(n);
            continue;
          }
          active.push(n);
          sumTC += n.credits;
          sumTCHP += n.tchp;
          sumTuition += n.estimatedTuitionVnd;
          if (n.mandatory) mandTC += n.credits;
          else optTC += n.credits;

          if (st === 2 && n.credits > 0 && grade && GRADE_SCALE[grade] !== undefined) {
            semGradePoints += GRADE_SCALE[grade] * n.credits;
            semGradedTC += n.credits;
          }
        }

        const modMap = new Map<string, RoadmapNode[]>();
        for (const n of active) {
          const modName = n.module || "Khác";
          const arr = modMap.get(modName);
          if (arr) arr.push(n);
          else modMap.set(modName, [n]);
        }

        for (const arr of modMap.values()) {
          arr.sort((a, b) => {
            if (b.credits !== a.credits) return b.credits - a.credits;
            if (b.tchp !== a.tchp) return b.tchp - a.tchp;
            return a.order - b.order;
          });
        }

        const moduleGroups = Array.from(modMap.entries())
          .sort((a, b) => {
            const isMandA = a[1].some((c) => c.mandatory);
            const isMandB = b[1].some((c) => c.mandatory);
            if (isMandA !== isMandB) return isMandA ? -1 : 1;
            const totTcA = a[1].reduce((s, c) => s + c.credits, 0);
            const totTcB = b[1].reduce((s, c) => s + c.credits, 0);
            if (totTcB !== totTcA) return totTcB - totTcA;
            const totTchpA = a[1].reduce((s, c) => s + c.tchp, 0);
            const totTchpB = b[1].reduce((s, c) => s + c.tchp, 0);
            return totTchpB - totTchpA;
          })
          .map(([title, items]) => ({
            title,
            items,
            isMandatoryGroup: items.some((c) => c.mandatory),
            totalTC: Math.round(items.reduce((s, c) => s + c.credits, 0) * 10) / 10,
            totalTCHP: Math.round(items.reduce((s, c) => s + c.tchp, 0) * 10) / 10,
          }));

        ignored.sort((a, b) => {
          if (b.credits !== a.credits) return b.credits - a.credits;
          return a.order - b.order;
        });

        return {
          title: tierTitle,
          sumTC: Math.round(sumTC * 10) / 10,
          sumTCHP: Math.round(sumTCHP * 10) / 10,
          sumTuition: Math.round(sumTuition),
          mandTC: Math.round(mandTC * 10) / 10,
          optTC: Math.round(optTC * 10) / 10,
          semGpa: semGradedTC > 0 ? semGradePoints / semGradedTC : null,
          semGradedTC: Math.round(semGradedTC * 10) / 10,
          moduleGroups,
          ignored,
        };
      })
      .filter((col): col is NonNullable<typeof col> => col !== null);
  }, [tiers, nodes, getEffectiveSemester, getStatus, getGrade]);

  const recomputeEdges = useCallback(() => {
    const container = boardRef.current;
    if (!container || edges.length === 0) {
      setDrawnEdges([]);
      return;
    }

    const w = container.scrollWidth;
    const h = container.scrollHeight;
    setSvgSize({ w, h });

    if (appSettings.arrowMode === "hover" && !hoveredId) {
      setDrawnEdges([]);
      return;
    }

    const cr = container.getBoundingClientRect();
    const next: DrawnEdge[] = [];

    for (const [u, v] of edges) {
      const elU = cardRefs.current.get(u);
      const elV = cardRefs.current.get(v);
      const nodeU = nodeById.get(u);
      const nodeV = nodeById.get(v);
      if (!elU || !elV || !nodeU || !nodeV) continue;

      const statU = getStatus(nodeU);
      const statV = getStatus(nodeV);
      if ((statU === 3 || statV === 3) && hoveredId !== u && hoveredId !== v) {
        continue;
      }

      const isOutgoing = Boolean(hoveredId && u === hoveredId);
      const isIncoming = Boolean(hoveredId && v === hoveredId);

      if (hoveredId && !isOutgoing && !isIncoming) {
        if (appSettings.arrowMode === "hover") continue;
      }

      const ru = elU.getBoundingClientRect();
      const rv = elV.getBoundingClientRect();

      const uLeft = ru.left - cr.left + container.scrollLeft;
      const uRight = uLeft + ru.width;
      const uY = ru.top - cr.top + container.scrollTop + ru.height / 2;

      const vLeft = rv.left - cr.left + container.scrollLeft;
      const vRight = vLeft + rv.width;
      const vY = rv.top - cr.top + container.scrollTop + rv.height / 2;

      let x1 = uRight;
      let x2 = vLeft;
      if (vLeft < uRight - 10 && uLeft < vRight - 10) {
        x1 = uLeft;
        x2 = vLeft;
      } else if (vLeft < uRight - 10) {
        x1 = uLeft;
        x2 = vRight;
      }

      const dx = Math.max(28, Math.min(80, Math.abs(x2 - x1) / 2));
      const d =
        x2 >= x1
          ? `M ${x1} ${uY} C ${x1 + dx} ${uY}, ${x2 - dx} ${vY}, ${x2} ${vY}`
          : `M ${x1} ${uY} C ${x1 - dx} ${uY}, ${x2 - dx} ${vY}, ${x2} ${vY}`;

      if (isOutgoing) {
        next.push({ key: `${u}->${v}`, d, kind: "outgoing" });
      } else if (isIncoming) {
        next.push({ key: `${u}->${v}`, d, kind: "incoming" });
      } else if (!hoveredId && appSettings.arrowMode === "all") {
        next.push({ key: `${u}->${v}`, d, kind: "faint" });
      }
    }

    setDrawnEdges(next);
  }, [edges, appSettings.arrowMode, hoveredId, nodeById, getStatus]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(recomputeEdges);
    });
    return () => cancelAnimationFrame(raf);
  }, [recomputeEdges, semesterColumns]);

  useEffect(() => {
    const onResize = () => recomputeEdges();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [recomputeEdges]);

  function changeStatus(node: RoadmapNode, status: RoadmapStatus) {
    setUserData((prev) => {
      const current = prev[node.id] ?? {};
      const nextGrade =
        status === 2 && !current.grade && node.credits > 0 ? "A" : current.grade;
      return {
        ...prev,
        [node.id]: {
          ...current,
          status,
          ...(nextGrade !== undefined ? { grade: nextGrade } : {}),
        },
      };
    });
  }

  function changeGrade(node: RoadmapNode, grade: RoadmapGrade) {
    setUserData((prev) => ({
      ...prev,
      [node.id]: {
        ...(prev[node.id] ?? {}),
        grade,
        ...(grade ? { status: 2 as RoadmapStatus } : {}),
      },
    }));
  }

  function openSettingsModal(node: RoadmapNode) {
    setEditingId(node.id);
    setFormSem(getEffectiveSemester(node));
    setFormStatus(getStatus(node));
    setFormGrade(getGrade(node));
  }

  function saveSettingsModal() {
    if (!editingId) return;
    setUserData((prev) => ({
      ...prev,
      [editingId]: {
        ...(prev[editingId] ?? {}),
        semester: formSem,
        status: formStatus,
        grade: formGrade,
      },
    }));
    setEditingId(null);
    showToast("Đã cập nhật cài đặt môn học");
  }

  function resetCourseSemester() {
    if (!editingId) return;
    setUserData((prev) => {
      const entry = prev[editingId];
      if (!entry) return prev;
      const copy = { ...entry };
      delete copy.semester;
      return { ...prev, [editingId]: copy };
    });
    setEditingId(null);
    showToast("Đã đưa môn học về kỳ gợi ý gốc");
  }

  function toggleArrowMode() {
    setAppSettings((prev) => ({
      arrowMode: prev.arrowMode === "hover" ? "all" : "hover",
    }));
  }

  function resetAllData() {
    if (
      window.confirm(
        `Khôi phục toàn bộ trạng thái, điểm số và kỳ học của ${curriculum.programCode} về mặc định ban đầu?`
      )
    ) {
      setUserData({});
      window.localStorage.removeItem(storageKey);
      showToast("Đã đặt lại lộ trình về mặc định");
    }
  }

  function exportJson() {
    try {
      const payload = {
        app: `HUST_HELPER_${curriculum.programCode}_ROADMAP`,
        programCode: curriculum.programCode,
        version: "2026",
        exportAt: new Date().toISOString(),
        userData,
        appSettings,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
      const a = document.createElement("a");
      a.href = url;
      a.download = `HUST_${curriculum.programCode}_LoTrinh_${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("Đã xuất file sao lưu JSON");
    } catch {
      showToast("Không thể xuất file JSON");
    }
  }

  function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const content = JSON.parse(String(ev.target?.result ?? "{}"));
        const importedUserData =
          content &&
          typeof content === "object" &&
          content.userData &&
          typeof content.userData === "object"
            ? content.userData
            : content;

        if (
          !importedUserData ||
          typeof importedUserData !== "object" ||
          Array.isArray(importedUserData)
        ) {
          window.alert("File JSON không hợp lệ: không tìm thấy dữ liệu môn học.");
          return;
        }

        const count = Object.keys(importedUserData).length;
        if (
          window.confirm(
            `Tìm thấy dữ liệu cá nhân hóa của ${count} môn học. Nạp và ghi đè lộ trình ${curriculum.programCode} hiện tại?`
          )
        ) {
          setUserData(importedUserData as RoadmapUserData);
          if (
            content?.appSettings?.arrowMode === "hover" ||
            content?.appSettings?.arrowMode === "all"
          ) {
            setAppSettings({ arrowMode: content.appSettings.arrowMode });
          }
          showToast(`Đã nhập thành công dữ liệu của ${count} môn`);
        }
      } catch (err) {
        window.alert(
          `Lỗi đọc file JSON: ${err instanceof Error ? err.message : "Không xác định"}`
        );
      }
    };
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  }

  const hoveredNode = hoveredId ? nodeById.get(hoveredId) ?? null : null;
  const hoveredMeta = hoveredNode?.courseId
    ? courseMeta[hoveredNode.courseId.toUpperCase()]
    : undefined;
  const hoveredPreds = hoveredId ? predsOf.get(hoveredId) ?? [] : [];
  const hoveredSuccs = hoveredId ? succsOf.get(hoveredId) ?? [] : [];

  const editingNode = editingId ? nodeById.get(editingId) ?? null : null;
  const detailNode = detailId ? nodeById.get(detailId) ?? null : null;
  const detailMeta = detailNode?.courseId
    ? courseMeta[detailNode.courseId.toUpperCase()]
    : undefined;

  const cpaRank = stats.cpa !== null ? getAcademicRank(stats.cpa) : null;

  return (
    <div className="space-y-5">
      {/* Sticky Overview / Hover Info Panel */}
      <div className="sticky top-16 z-30 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-md backdrop-blur sm:p-5">
        {hoveredNode ? (
          <div className="min-h-[124px] space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-[#c8102e] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                {hoveredNode.courseId ?? "HP"}
              </span>
              <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                {hoveredNode.name}
                {hoveredNode.nameEn && (
                  <span className="ml-1.5 font-normal text-slate-500">
                    ({hoveredNode.nameEn})
                  </span>
                )}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
              <span className="rounded-md bg-sky-100 px-2 py-0.5 text-sky-800 tabular-nums">
                {hoveredNode.credits} TCHT
              </span>
              <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[#9e0b22] tabular-nums">
                {hoveredNode.tchp} TCHP
              </span>
              <span className="rounded-md bg-slate-900 px-2 py-0.5 text-white tabular-nums">
                {formatVnd(hoveredNode.estimatedTuitionVnd)}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                {hoveredNode.module}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 ${
                  hoveredNode.mandatory
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-purple-100 text-purple-800"
                }`}
              >
                {hoveredNode.mandatory ? "Bắt buộc" : "Tự chọn"}
              </span>
              <span className="text-slate-500">
                • Kỳ hiện tại: {getEffectiveSemester(hoveredNode)}
                {hoveredNode.creditInfo ? ` • ${hoveredNode.creditInfo}` : ""}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-3">
              <p>
                <span className="font-bold text-rose-700">Tiên quyết:</span>{" "}
                {hoveredMeta?.prereq || "Không"}
              </p>
              <p>
                <span className="font-bold text-emerald-700">Học trước:</span>{" "}
                {hoveredMeta?.precourse ||
                  (hoveredPreds.length > 0 ? hoveredPreds.join(", ") : "Không")}
              </p>
              <p>
                <span className="font-bold text-sky-700">Song hành:</span>{" "}
                {hoveredMeta?.coreq || "Không"}
              </p>
            </div>
            <p className="text-[11px] text-slate-500">
              Mũi tên xanh lá: học phần học trước/tiên quyết • Mũi tên đỏ: học phần cần môn này • Click thẻ để xem chi tiết &amp; đề cương.
            </p>
          </div>
        ) : (
          <div className="grid min-h-[124px] grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                  <span>Tổng TC lộ trình</span>
                </div>
                <p className="mt-1 tabular-nums text-lg font-bold text-slate-900">
                  {stats.totalActiveTC} TC
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Chuẩn TN: {curriculum.totalCredits} TC
                </p>
              </div>

              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                  <GraduationCap className="h-3.5 w-3.5" />
                  <span>CPA tích lũy (Hệ 4)</span>
                </div>
                <p className="mt-1 tabular-nums text-lg font-bold text-emerald-800">
                  {stats.cpa !== null ? stats.cpa.toFixed(2) : "—"}
                  <span className="ml-1 text-xs font-medium text-emerald-700">
                    / 4.0
                  </span>
                </p>
                <p className="text-[11px] tabular-nums">
                  {cpaRank ? (
                    <span className={`font-semibold ${cpaRank.colorClass}`}>
                      {cpaRank.label} ({stats.totalGradedTC} TC)
                    </span>
                  ) : (
                    <span className="text-slate-500">Chưa có môn có điểm</span>
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                <div className="text-[11px] font-semibold text-slate-500">
                  Tiến độ tín chỉ
                </div>
                <p className="mt-1 tabular-nums text-sm font-bold text-slate-900">
                  <span className="text-emerald-700">{stats.totalLearnedTC}</span>{" "}
                  đã học •{" "}
                  <span className="text-[#c8102e]">{stats.totalLearningTC}</span>{" "}
                  đang học
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  Còn lại: {stats.totalRemainingTC} TC
                </p>
              </div>

              <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#9e0b22]">
                  <Wallet className="h-3.5 w-3.5" />
                  <span>Tổng TCHP &amp; Học phí</span>
                </div>
                <p className="mt-1 tabular-nums text-base font-bold text-[#c8102e]">
                  {stats.totalActiveTCHP.toFixed(1)} TCHP
                </p>
                <p className="text-[11px] font-medium text-slate-700 tabular-nums">
                  {curriculum.tuition.billingMode === "semester_flat"
                    ? "Trọn gói theo kỳ"
                    : formatVnd(stats.totalActiveTuitionVnd)}
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-2.5 lg:col-span-5 lg:border-l lg:border-slate-200 lg:pl-4">
              <div className="flex flex-wrap items-center gap-2">
                {edges.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleArrowMode}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      appSettings.arrowMode === "hover"
                        ? "border-[#c8102e] bg-rose-50 text-[#c8102e]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {appSettings.arrowMode === "hover" ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                    <span>
                      Mũi tên:{" "}
                      {appSettings.arrowMode === "hover"
                        ? "Khi rê chuột"
                        : "Hiện tất cả"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={exportJson}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Xuất JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Nhập JSON</span>
                </button>

                <button
                  type="button"
                  onClick={resetAllData}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Đặt lại</span>
                </button>
              </div>

              <div className="space-y-1 text-[11px] leading-relaxed text-slate-500">
                <p>
                  • Chọn dropdown trên mỗi thẻ để đổi trạng thái &amp; nhập điểm
                  hệ 4; bấm nút bánh răng để chuyển kỳ học.
                </p>
                <p>
                  • Tự động lưu trình duyệt theo ngành{" "}
                  <strong className="text-slate-700">{curriculum.programCode}</strong>.
                  {edges.length > 0
                    ? ` Đang kết nối ${edges.length} quan hệ tiên quyết.`
                    : " Ngành này chưa có dữ liệu mũi tên tiên quyết."}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <input
        ref={importInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleImportFile}
      />

      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-4 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          {toast}
        </div>
      )}

      {curriculum.curriculumCompleteness !== "full_semester_plan" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            Chương trình gốc <strong>{curriculum.programCode}</strong> chưa gắn
            số học kỳ cố định cho một số học phần. Các môn này nằm ở cột{" "}
            <strong>Chưa xếp kỳ</strong> — bạn có thể bấm biểu tượng bánh răng
            trên từng môn để tự xếp vào Học kỳ 1–{tiers.length - 2} hoặc Kỳ Hè.
          </p>
        </div>
      )}

      {/* Horizontal Scrolling Semester Board */}
      <div
        ref={boardRef}
        onScroll={recomputeEdges}
        className="relative flex min-h-[60vh] items-start gap-4 overflow-x-auto pb-8 pt-1"
      >
        {svgSize.w > 0 && svgSize.h > 0 && drawnEdges.length > 0 && (
          <svg
            aria-hidden="true"
            width={svgSize.w}
            height={svgSize.h}
            viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
            className="pointer-events-none absolute top-0 left-0 z-0"
            style={{ width: svgSize.w, height: svgSize.h }}
          >
            <defs>
              <marker
                id="rm-arrow-faint"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#94a3b8" />
              </marker>
              <marker
                id="rm-arrow-green"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
              </marker>
              <marker
                id="rm-arrow-red"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#c8102e" />
              </marker>
            </defs>
            {drawnEdges.map((edge) => (
              <path
                key={edge.key}
                d={edge.d}
                fill="none"
                stroke={
                  edge.kind === "outgoing"
                    ? "#c8102e"
                    : edge.kind === "incoming"
                      ? "#10b981"
                      : "#94a3b8"
                }
                strokeWidth={edge.kind === "faint" ? 1.2 : 2.6}
                strokeOpacity={edge.kind === "faint" ? 0.22 : 1}
                markerEnd={
                  edge.kind === "outgoing"
                    ? "url(#rm-arrow-red)"
                    : edge.kind === "incoming"
                      ? "url(#rm-arrow-green)"
                      : "url(#rm-arrow-faint)"
                }
              />
            ))}
          </svg>
        )}

        {semesterColumns.map((col) => (
          <section
            key={col.title}
            className="relative z-10 flex w-[272px] shrink-0 flex-col gap-3"
          >
            <div className="rounded-xl bg-slate-900 px-3 py-2.5 text-center text-white shadow-sm">
              <h3 className="text-sm font-bold tracking-tight">{col.title}</h3>
              <p className="mt-0.5 tabular-nums text-[11px] font-semibold text-sky-300">
                {col.sumTC} TC • {col.sumTCHP.toFixed(1)} TCHP
              </p>
              {curriculum.tuition.billingMode === "tchp" && (
                <p className="mt-0.5 tabular-nums text-[11px] font-medium text-rose-300">
                  {formatVnd(col.sumTuition)}
                </p>
              )}
              {col.semGpa !== null && (
                <div className="mt-1.5 rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 tabular-nums text-[11px] font-bold text-emerald-300">
                  GPA: {col.semGpa.toFixed(2)} / 4.0 ({col.semGradedTC}/{col.sumTC} TC)
                </div>
              )}
              <p className="mt-1 tabular-nums text-[10px] text-slate-400">
                {col.mandTC} TC bắt buộc • {col.optTC} TC tự chọn
              </p>
            </div>

            {col.moduleGroups.map((group) => (
              <div
                key={group.title}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
              >
                <div
                  title={group.title}
                  className={`flex items-center justify-between gap-1.5 rounded-lg border-l-3 px-2 py-1 text-[11px] font-bold ${
                    group.isMandatoryGroup
                      ? "border-sky-600 bg-sky-50 text-sky-900"
                      : "border-purple-600 bg-purple-50 text-purple-900"
                  }`}
                >
                  <span className="truncate">{group.title}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 tabular-nums text-[10px] font-semibold ${
                      group.isMandatoryGroup
                        ? "bg-sky-200/70 text-sky-900"
                        : "bg-purple-200/70 text-purple-900"
                    }`}
                  >
                    {group.totalTC}TC
                  </span>
                </div>

                {group.items.map((node) => (
                  <CourseCard
                    key={node.id}
                    node={node}
                    currentTier={col.title}
                    status={getStatus(node)}
                    grade={getGrade(node)}
                    hoveredId={hoveredId}
                    isPred={hoveredPreds.includes(node.id)}
                    isSucc={hoveredSuccs.includes(node.id)}
                    onRegisterRef={(el) => {
                      if (el) cardRefs.current.set(node.id, el);
                      else cardRefs.current.delete(node.id);
                    }}
                    onHoverStart={() => setHoveredId(node.id)}
                    onHoverEnd={() => setHoveredId(null)}
                    onOpenDetail={() => setDetailId(node.id)}
                    onOpenSettings={() => openSettingsModal(node)}
                    onChangeStatus={(st) => changeStatus(node, st)}
                    onChangeGrade={(gr) => changeGrade(node, gr)}
                  />
                ))}
              </div>
            ))}

            {col.ignored.length > 0 && (
              <div className="flex flex-col gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/90 p-2">
                <div className="flex items-center justify-between gap-1.5 rounded-lg border-l-3 border-slate-400 bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">
                  <span className="truncate">Không học / Đã bỏ qua</span>
                  <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                    {col.ignored.length} môn
                  </span>
                </div>
                {col.ignored.map((node) => (
                  <CourseCard
                    key={node.id}
                    node={node}
                    currentTier={col.title}
                    status={3}
                    grade={getGrade(node)}
                    hoveredId={hoveredId}
                    isPred={hoveredPreds.includes(node.id)}
                    isSucc={hoveredSuccs.includes(node.id)}
                    onRegisterRef={(el) => {
                      if (el) cardRefs.current.set(node.id, el);
                      else cardRefs.current.delete(node.id);
                    }}
                    onHoverStart={() => setHoveredId(node.id)}
                    onHoverEnd={() => setHoveredId(null)}
                    onOpenDetail={() => setDetailId(node.id)}
                    onOpenSettings={() => openSettingsModal(node)}
                    onChangeStatus={(st) => changeStatus(node, st)}
                    onChangeGrade={(gr) => changeGrade(node, gr)}
                  />
                ))}
              </div>
            )}

            {col.moduleGroups.length === 0 && col.ignored.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/60 px-3 py-6 text-center text-xs text-slate-400">
                Chưa có học phần nào trong kỳ này
              </div>
            )}
          </section>
        ))}
      </div>

      {/* Color Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-xs text-slate-700 shadow-xs">
        {(Object.keys(CATEGORY_META) as CourseCategory[]).map((cat) => (
          <span key={cat} className="inline-flex items-center gap-2">
            <span
              className={`inline-block h-3.5 w-3.5 rounded border ${CATEGORY_META[cat].swatchClass}`}
            />
            <span>{CATEGORY_META[cat].label}</span>
          </span>
        ))}
      </div>

      {/* Course Detail Modal */}
      {detailNode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chi tiết học phần ${detailNode.courseId ?? detailNode.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setDetailId(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[#c8102e] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                    {detailNode.courseId ?? "HP"}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                    {getEffectiveSemester(detailNode)}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                      detailNode.mandatory
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-purple-100 text-purple-800"
                    }`}
                  >
                    {detailNode.mandatory ? "Bắt buộc" : "Tự chọn"}
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-bold text-slate-900">
                  {detailNode.name}
                </h3>
                {detailNode.nameEn && (
                  <p className="text-sm text-slate-500">{detailNode.nameEn}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailId(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Số tín chỉ</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-slate-900">
                  {detailNode.credits} TC
                </p>
              </div>
              <div className="rounded-xl bg-rose-50/70 p-3">
                <p className="text-[#9e0b22]">TCHP quy đổi</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-[#c8102e]">
                  {detailNode.tchp} TCHP
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Học phí dự kiến</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-slate-900">
                  {formatVnd(detailNode.estimatedTuitionVnd)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Phân bổ giờ</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                  {detailNode.creditInfo || "—"}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-700">
              <p>
                <strong>Khối kiến thức:</strong> {detailNode.module}
              </p>
              <p>
                <strong>Điều kiện tiên quyết:</strong>{" "}
                {detailMeta?.prereq || "Không / Đang cập nhật"}
              </p>
              <p>
                <strong>Học phần học trước:</strong>{" "}
                {detailMeta?.precourse ||
                  ((predsOf.get(detailNode.id) ?? []).length > 0
                    ? (predsOf.get(detailNode.id) ?? []).join(", ")
                    : "Không / Đang cập nhật")}
              </p>
              <p>
                <strong>Học phần song hành:</strong>{" "}
                {detailMeta?.coreq || "Không / Đang cập nhật"}
              </p>
            </div>

            {detailMeta?.obj && (
              <div className="mt-4">
                <h4 className="text-sm font-bold text-[#c8102e]">
                  1. Mục tiêu học phần &amp; Chuẩn đầu ra (CLOs)
                </h4>
                <p className="mt-1.5 text-justify text-xs leading-relaxed text-slate-700 sm:text-sm">
                  {detailMeta.obj}
                </p>
              </div>
            )}

            {detailMeta?.content && (
              <div className="mt-4">
                <h4 className="text-sm font-bold text-[#c8102e]">
                  2. Nội dung giảng dạy chi tiết
                </h4>
                <p className="mt-1.5 text-justify text-xs leading-relaxed text-slate-700 sm:text-sm">
                  {detailMeta.content}
                </p>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
              {detailNode.courseId && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailNode;
                    setDetailId(null);
                    setApiCourseDetail({
                      courseId: target.courseId!,
                      nameVi: target.name,
                      nameEn: target.nameEn,
                      credits: target.credits,
                      creditInfo: target.creditInfo,
                      tchp: target.tchp,
                      outlineUrl: target.outlineUrl,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#9e0b22]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Mô tả chi tiết &amp; Giáo trình (HUST)</span>
                </button>
              )}
              {detailNode.outlineUrl ? (
                <a
                  href={detailNode.outlineUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#c8102e]"
                >
                  <span>Tải đề cương chính thức HUST</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span className="text-xs text-slate-400">
                  Chưa có liên kết đề cương trực tuyến
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = detailNode;
                  setDetailId(null);
                  openSettingsModal(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-[#c8102e] hover:text-[#c8102e]"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Chuyển kỳ / Nhập điểm</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <CourseDetailModal
        course={apiCourseDetail}
        onClose={() => setApiCourseDetail(null)}
      />

      {/* Course Settings / Move Semester Modal */}
      {editingNode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Cài đặt môn học ${editingNode.courseId ?? editingNode.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setEditingId(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <span className="font-mono text-xs font-bold text-[#c8102e]">
                  {editingNode.courseId ?? "HP"}
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {editingNode.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                aria-label="Đóng"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="rm-sem-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Kỳ học dự kiến
                </label>
                <select
                  id="rm-sem-select"
                  value={formSem}
                  onChange={(e) => setFormSem(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
                >
                  {tiers.map((t) => (
                    <option key={t} value={t}>
                      {t}
                      {t === editingNode.defaultSemester ? " (Mặc định)" : ""}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Kỳ học gợi ý gốc trong CTĐT: {editingNode.defaultSemester}
                </p>
              </div>

              <div>
                <label
                  htmlFor="rm-status-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Trạng thái
                </label>
                <select
                  id="rm-status-select"
                  value={formStatus}
                  onChange={(e) =>
                    setFormStatus(Number(e.target.value) as RoadmapStatus)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {editingNode.credits > 0 && (
                <div>
                  <label
                    htmlFor="rm-grade-select"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Điểm chữ / Hệ 4 (khi đã học xong)
                  </label>
                  <select
                    id="rm-grade-select"
                    value={formGrade}
                    onChange={(e) =>
                      setFormGrade(e.target.value as RoadmapGrade)
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
                  >
                    <option value="">-- Chưa nhập điểm --</option>
                    {GRADE_OPTIONS.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="mt-6 flex gap-2.5">
              <button
                type="button"
                onClick={resetCourseSemester}
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Về kỳ gốc
              </button>
              <button
                type="button"
                onClick={saveSettingsModal}
                className="flex-1 rounded-xl bg-[#c8102e] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#9e0b22]"
              >
                Lưu thay đổi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CourseCard({
  node,
  currentTier,
  status,
  grade,
  hoveredId,
  isPred,
  isSucc,
  onRegisterRef,
  onHoverStart,
  onHoverEnd,
  onOpenDetail,
  onOpenSettings,
  onChangeStatus,
  onChangeGrade,
}: {
  node: RoadmapNode;
  currentTier: string;
  status: RoadmapStatus;
  grade: RoadmapGrade;
  hoveredId: string | null;
  isPred: boolean;
  isSucc: boolean;
  onRegisterRef: (el: HTMLDivElement | null) => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onOpenDetail: () => void;
  onOpenSettings: () => void;
  onChangeStatus: (st: RoadmapStatus) => void;
  onChangeGrade: (gr: RoadmapGrade) => void;
}) {
  const isMoved = node.defaultSemester !== currentTier;
  const isHovered = hoveredId === node.id;
  const isDimmed = Boolean(hoveredId && !isHovered && !isPred && !isSucc);

  const catStyle = CATEGORY_META[node.cat].cardClass;

  let statusClass = catStyle;
  if (status === 1) {
    statusClass = `${catStyle} ring-2 ring-[#c8102e] border-[#c8102e]`;
  } else if (status === 2) {
    statusClass = "bg-emerald-50/90 border-emerald-300";
  } else if (status === 3) {
    statusClass = "bg-slate-50 border-dashed border-slate-300 opacity-50";
  }

  let hoverRing = "";
  if (isHovered) hoverRing = "outline-3 outline-sky-500 z-20 shadow-lg";
  else if (isPred) hoverRing = "outline-3 outline-emerald-500 z-20 !opacity-100";
  else if (isSucc) hoverRing = "outline-3 outline-[#c8102e] z-20 !opacity-100";

  const statusSelectColors: Record<RoadmapStatus, string> = {
    0: "bg-white border-slate-200 text-slate-600",
    1: "bg-rose-50 border-rose-300 text-[#c8102e] font-bold",
    2: "bg-emerald-50 border-emerald-300 text-emerald-700 font-bold",
    3: "bg-slate-100 border-slate-300 text-slate-500",
  };

  return (
    <div
      ref={onRegisterRef}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      onClick={onOpenDetail}
      className={`cursor-pointer rounded-lg border p-2.5 text-xs transition-all duration-150 ${statusClass} ${hoverRing} ${
        isDimmed ? "opacity-20" : ""
      }`}
    >
      <div className="mb-1 flex items-start justify-between gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <span
            className={`font-mono text-[12px] font-bold ${
              status === 2
                ? "text-emerald-800"
                : status === 3
                  ? "text-slate-400 line-through"
                  : "text-slate-900"
            }`}
          >
            {node.courseId ?? "—"}
          </span>
          {isMoved && (
            <span
              title={`Kỳ gợi ý gốc: ${node.defaultSemester}`}
              className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold text-[#c8102e]"
            >
              <MapPin className="h-2.5 w-2.5" />
              Gốc: {formatShortSemesterLabel(node.defaultSemester)}
            </span>
          )}
        </div>

        <button
          type="button"
          title="Chuyển kỳ học & cài đặt"
          aria-label={`Chuyển kỳ học cho ${node.courseId ?? node.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenSettings();
          }}
          className="shrink-0 rounded border border-slate-200 bg-white p-0.5 text-slate-500 transition-colors hover:border-[#c8102e] hover:text-[#c8102e]"
        >
          <Settings2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <p
        className={`mb-2 text-[11.5px] leading-snug font-medium ${
          status === 3 ? "text-slate-400 line-through" : "text-slate-800"
        }`}
      >
        {node.name}
      </p>

      <div
        className="mb-2 flex flex-wrap items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        <select
          aria-label={`Trạng thái môn ${node.courseId ?? node.name}`}
          value={status}
          onChange={(e) =>
            onChangeStatus(Number(e.target.value) as RoadmapStatus)
          }
          className={`rounded border px-1.5 py-0.5 text-[10px] outline-none ${statusSelectColors[status]}`}
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.short}
            </option>
          ))}
        </select>

        {status === 2 && node.credits > 0 && (
          <select
            aria-label={`Điểm chữ môn ${node.courseId ?? node.name}`}
            value={grade}
            onChange={(e) => onChangeGrade(e.target.value as RoadmapGrade)}
            className="rounded border border-emerald-400 bg-emerald-50 px-1 py-0.5 text-[10px] font-bold text-emerald-800 outline-none"
          >
            <option value="">-- Điểm</option>
            {GRADE_OPTIONS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.value} ({GRADE_SCALE[g.value].toFixed(1)})
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 text-[10px]">
        <span className="rounded bg-slate-900/8 px-1.5 py-0.5 font-bold text-slate-900 tabular-nums">
          {node.credits} TC
        </span>
        <span className="rounded bg-rose-100/90 px-1.5 py-0.5 font-bold text-[#9e0b22] tabular-nums">
          {node.tchp} TCHP
        </span>
        {!node.mandatory && (
          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-semibold text-purple-800">
            Tự chọn
          </span>
        )}
        {status === 2 && grade && GRADE_SCALE[grade] !== undefined && (
          <span className="rounded border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800 tabular-nums">
            {grade} ({GRADE_SCALE[grade].toFixed(1)})
          </span>
        )}
        {node.creditInfo && (
          <span className="ml-auto font-mono text-[9.5px] text-slate-500">
            {node.creditInfo}
          </span>
        )}
      </div>
    </div>
  );
}
