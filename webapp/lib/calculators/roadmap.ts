import { getCourseKey } from "@/lib/calculators/tuition";
import { VERIFIED_PREREQ_EDGES } from "@/lib/data/roadmap-edges";
import type { CurriculumCourse, ProgramCurriculum } from "@/types/hust";

export type RoadmapStatus = 0 | 1 | 2 | 3;
// 0: Chưa học, 1: Đang học, 2: Đã học, 3: Không học / Đã bỏ qua

export type RoadmapGrade =
  | ""
  | "A+"
  | "A"
  | "B+"
  | "B"
  | "C+"
  | "C"
  | "D+"
  | "D"
  | "F";

export type ArrowMode = "hover" | "all";

export interface RoadmapUserEntry {
  semester?: string;
  status?: RoadmapStatus;
  grade?: RoadmapGrade;
}

export type RoadmapUserData = Record<string, RoadmapUserEntry>;

export interface RoadmapAppSettings {
  arrowMode: ArrowMode;
}

export type CourseCategory =
  | "basic"
  | "core"
  | "project"
  | "elective"
  | "internship"
  | "thesis"
  | "general";

export interface RoadmapNode {
  id: string;
  courseId: string | null;
  name: string;
  nameEn: string;
  credits: number;
  creditInfo: string;
  tchp: number;
  estimatedTuitionVnd: number;
  unitPriceVnd: number;
  mandatory: boolean;
  module: string;
  subBlock: string;
  outlineUrl: string;
  tchpRule: string;
  cat: CourseCategory;
  defaultSemester: string;
  order: number;
}

export const GRADE_SCALE: Record<Exclude<RoadmapGrade, "">, number> = {
  "A+": 4.0,
  A: 4.0,
  "B+": 3.5,
  B: 3.0,
  "C+": 2.5,
  C: 2.0,
  "D+": 1.5,
  D: 1.0,
  F: 0.0,
};

export const GRADE_OPTIONS: Array<{ value: Exclude<RoadmapGrade, "">; label: string }> = [
  { value: "A+", label: "A+ (Xuất sắc - 4.0)" },
  { value: "A", label: "A (Giỏi - 4.0)" },
  { value: "B+", label: "B+ (Khá giỏi - 3.5)" },
  { value: "B", label: "B (Khá - 3.0)" },
  { value: "C+", label: "C+ (TB khá - 2.5)" },
  { value: "C", label: "C (Trung bình - 2.0)" },
  { value: "D+", label: "D+ (TB yếu - 1.5)" },
  { value: "D", label: "D (Yếu - 1.0)" },
  { value: "F", label: "F (Kém / Học lại - 0.0)" },
];

export const STATUS_OPTIONS: Array<{ value: RoadmapStatus; label: string; short: string }> = [
  { value: 0, label: "Chưa học (Mặc định)", short: "Chưa học" },
  { value: 1, label: "Đang học", short: "Đang học" },
  { value: 2, label: "Đã học (Có điểm tổng kết)", short: "Đã học" },
  { value: 3, label: "Không học / Đã bỏ qua", short: "Không học" },
];

export const CATEGORY_META: Record<
  CourseCategory,
  { label: string; cardClass: string; swatchClass: string }
> = {
  basic: {
    label: "Toán & Khoa học cơ bản",
    cardClass: "bg-rose-50 border-rose-200/90 hover:border-rose-300",
    swatchClass: "bg-rose-100 border-rose-300",
  },
  core: {
    label: "Cơ sở & cốt lõi ngành",
    cardClass: "bg-sky-50 border-sky-200/90 hover:border-sky-300",
    swatchClass: "bg-sky-100 border-sky-300",
  },
  project: {
    label: "Đồ án môn học / Project",
    cardClass: "bg-amber-50 border-amber-200/90 hover:border-amber-300",
    swatchClass: "bg-amber-100 border-amber-300",
  },
  elective: {
    label: "Mô đun chuyên ngành tự chọn",
    cardClass: "bg-purple-50 border-purple-200/90 hover:border-purple-300",
    swatchClass: "bg-purple-100 border-purple-300",
  },
  internship: {
    label: "Thực tập kỹ thuật / DN",
    cardClass: "bg-emerald-50 border-emerald-200/90 hover:border-emerald-300",
    swatchClass: "bg-emerald-100 border-emerald-300",
  },
  thesis: {
    label: "Đồ án / Khóa luận tốt nghiệp",
    cardClass: "bg-orange-50 border-orange-200/90 hover:border-orange-300",
    swatchClass: "bg-orange-100 border-orange-300",
  },
  general: {
    label: "Đại cương / Bổ trợ / Ngoại ngữ / GDTC",
    cardClass: "bg-slate-50 border-slate-200 hover:border-slate-300",
    swatchClass: "bg-slate-100 border-slate-300",
  },
};

export function getAcademicRank(cpa: number): {
  label: string;
  colorClass: string;
} {
  if (cpa >= 3.6) return { label: "Xuất sắc", colorClass: "text-sky-700" };
  if (cpa >= 3.2) return { label: "Giỏi", colorClass: "text-emerald-700" };
  if (cpa >= 2.5) return { label: "Khá", colorClass: "text-amber-700" };
  if (cpa >= 2.0) return { label: "Trung bình", colorClass: "text-orange-700" };
  return { label: "Yếu/Kém", colorClass: "text-rose-700" };
}

export function classifyCourseCategory(course: CurriculumCourse): CourseCategory {
  const code = (course.courseId ?? "").trim().toUpperCase();
  const blockLower = (course.block ?? "").toLowerCase();
  const nameLower = (course.nameVi ?? "").toLowerCase();

  // Thesis / Graduation project
  if (
    /đồ án tốt nghiệp|khóa luận tốt nghiệp|graduation thesis|capstone/i.test(
      nameLower
    ) ||
    /tốt nghiệp/i.test(blockLower)
  ) {
    return "thesis";
  }

  // Internship
  if (
    /thực tập/i.test(nameLower) ||
    /thực tập|work placement|internship/i.test(blockLower)
  ) {
    return "internship";
  }

  // General / Political theory / PE / MIL / Foreign lang / Soft skills
  if (
    code.startsWith("PE") ||
    code.startsWith("MIL") ||
    code.startsWith("SSH") ||
    code.startsWith("FL") ||
    code === "EM1170" ||
    code === "EM1180" ||
    code === "ED3220" ||
    code === "ED3280" ||
    code === "EM1010" ||
    /giáo dục thể chất|quốc phòng|lý luận chính trị|tiếng anh|ngoại ngữ|bổ trợ|pháp luật đại cương/.test(
      blockLower
    )
  ) {
    return "general";
  }

  // Course projects
  if (
    /project|đồ án/i.test(nameLower) ||
    course.tchpRule === "course_project_2.0x"
  ) {
    return "project";
  }

  // Math & Basic sciences
  if (
    /toán và khoa học cơ bản|khoa học cơ bản|mathematics/.test(blockLower) ||
    code.startsWith("MI1") ||
    code.startsWith("MI2") ||
    code.startsWith("MI305") ||
    code.startsWith("PH1") ||
    code.startsWith("CH10") ||
    code === "IT1108" ||
    code === "IT1110" ||
    code === "IT1140" ||
    code === "IT3020"
  ) {
    return "basic";
  }

  // Elective modules
  if (
    !course.mandatory ||
    /mô đun|module|tự chọn|định hướng|chuyên ngành/.test(blockLower)
  ) {
    if (!course.mandatory) return "elective";
  }

  return "core";
}

export function getDefaultStatusForNode(node: RoadmapNode): RoadmapStatus {
  const id = (node.courseId ?? node.id).toUpperCase();
  // Keep PE1014 (Lý luận TDTT) active, default extra PE electives to ignored
  if (id.startsWith("PE") && id !== "PE1014" && !node.mandatory) {
    return 3;
  }
  return 0;
}

export function buildRoadmapData(curriculum: ProgramCurriculum): {
  tiers: string[];
  nodes: RoadmapNode[];
  edges: Array<[string, string]>;
  hasUnassignedByDefault: boolean;
} {
  const maxSemFromCourses = curriculum.courses.reduce(
    (max, c) => (typeof c.semester === "number" && c.semester > max ? c.semester : max),
    0
  );
  const expectedSems = Math.max(
    8,
    maxSemFromCourses,
    Math.round((curriculum.durationYears || 4) * 2)
  );
  const baseTiers: string[] = [];
  for (let i = 1; i <= expectedSems; i += 1) {
    baseTiers.push(`Học kỳ ${i}`);
  }

  const seenIds = new Set<string>();
  const nodes: RoadmapNode[] = [];
  let hasUnassigned = false;

  // Deduplicate courses keeping first occurrence
  curriculum.courses.forEach((c, idx) => {
    const key = getCourseKey(c);
    if (seenIds.has(key)) return;
    seenIds.add(key);

    let defaultSemester: string;
    if (typeof c.semester === "number" && c.semester >= 1) {
      defaultSemester = `Học kỳ ${c.semester}`;
    } else {
      hasUnassigned = true;
      defaultSemester = "Chưa xếp kỳ";
    }

    nodes.push({
      id: key,
      courseId: c.courseId,
      name: c.nameVi || c.courseId || "Học phần",
      nameEn: c.nameEn || "",
      credits: c.credits,
      creditInfo: c.creditInfo || "",
      tchp: c.tchp,
      estimatedTuitionVnd: c.estimatedTuitionVnd,
      unitPriceVnd: c.unitPriceVnd,
      mandatory: c.mandatory,
      module: (c.block || "Học phần khác").trim(),
      subBlock: (c.subBlock || "").trim(),
      outlineUrl: c.outlineUrl || "",
      tchpRule: c.tchpRule || "",
      cat: classifyCourseCategory(c),
      defaultSemester,
      order: idx,
    });
  });

  const tiers = [...baseTiers, "Kỳ Hè"];
  if (hasUnassigned) {
    tiers.push("Chưa xếp kỳ");
  }

  const nodeIdSet = new Set(nodes.map((n) => n.id.toUpperCase()));
  const edges: Array<[string, string]> = [];
  for (const [u, v] of VERIFIED_PREREQ_EDGES) {
    if (nodeIdSet.has(u.toUpperCase()) && nodeIdSet.has(v.toUpperCase())) {
      edges.push([u, v]);
    }
  }

  return {
    tiers,
    nodes,
    edges,
    hasUnassignedByDefault: hasUnassigned,
  };
}

export function formatShortSemesterLabel(tierTitle: string): string {
  if (tierTitle.startsWith("Học kỳ ")) {
    return tierTitle.replace("Học kỳ ", "K");
  }
  if (tierTitle === "Chưa xếp kỳ") return "Chưa xếp";
  return tierTitle;
}

export interface RoadmapSummaryStats {
  totalActiveTC: number;
  totalLearnedTC: number;
  totalLearningTC: number;
  totalRemainingTC: number;
  totalActiveTCHP: number;
  totalActiveTuitionVnd: number;
  totalGradePoints: number;
  totalGradedTC: number;
  cpa: number | null;
}

export function computeRoadmapStats(
  nodes: RoadmapNode[],
  userData: RoadmapUserData
): RoadmapSummaryStats {
  let totalActiveTC = 0;
  let totalLearnedTC = 0;
  let totalLearningTC = 0;
  let totalActiveTCHP = 0;
  let totalActiveTuitionVnd = 0;
  let totalGradePoints = 0;
  let totalGradedTC = 0;

  for (const n of nodes) {
    const entry = userData[n.id];
    const stat: RoadmapStatus =
      entry?.status !== undefined ? entry.status : getDefaultStatusForNode(n);
    const grade = entry?.grade ?? "";

    if (stat === 3) continue;

    totalActiveTC += n.credits;
    totalActiveTCHP += n.tchp;
    totalActiveTuitionVnd += n.estimatedTuitionVnd;

    if (stat === 2) {
      totalLearnedTC += n.credits;
      if (n.credits > 0 && grade && GRADE_SCALE[grade] !== undefined) {
        totalGradePoints += GRADE_SCALE[grade] * n.credits;
        totalGradedTC += n.credits;
      }
    } else if (stat === 1) {
      totalLearningTC += n.credits;
    }
  }

  return {
    totalActiveTC: Math.round(totalActiveTC * 10) / 10,
    totalLearnedTC: Math.round(totalLearnedTC * 10) / 10,
    totalLearningTC: Math.round(totalLearningTC * 10) / 10,
    totalRemainingTC: Math.max(
      0,
      Math.round((totalActiveTC - totalLearnedTC - totalLearningTC) * 10) / 10
    ),
    totalActiveTCHP: Math.round(totalActiveTCHP * 10) / 10,
    totalActiveTuitionVnd: Math.round(totalActiveTuitionVnd),
    totalGradePoints,
    totalGradedTC: Math.round(totalGradedTC * 10) / 10,
    cpa: totalGradedTC > 0 ? totalGradePoints / totalGradedTC : null,
  };
}
