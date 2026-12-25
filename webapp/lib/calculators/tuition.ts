import type {
  CurriculumCourse,
  ProgramCurriculum,
  SchoolCode,
} from "@/types/hust";

export type CourseSubGroupKind = "module" | "soft_skills" | "pe" | "general";

export interface CourseSubGroup {
  id: string;
  title: string;
  shortTag?: string;
  kind: CourseSubGroupKind;
  colorIndex?: number;
  moduleId?: string;
  courses: CurriculumCourse[];
}

export interface CourseGroup {
  id: string;
  title: string;
  subtitle: string;
  courseCount: number;
  totalCredits: number;
  totalTchp: number;
  totalEstimatedVnd: number;
  requiredCredits?: number | null;
  mandatoryCredits: number;
  electiveCredits: number;
  subGroups?: CourseSubGroup[];
  courses: CurriculumCourse[];
}

export interface CreditBreakdown {
  credits: number;
  lt: number;
  bt: number;
  tn: number;
  selfStudy: number;
}

export type StudyMultiplierOption = 1 | 1.5 | 2;

export interface TuitionCalculationResult {
  selectedCount: number;
  totalCredits: number;
  totalTchp: number;
  baseTuitionVnd: number;
  adjustedCourseTuitionVnd: number;
  partnerFeeVnd: number;
  grandTotalVnd: number;
  generalEdCount: number;
  majorCourseCount: number;
  militaryPackageCount: number;
}

export interface DefaultTuitionSelectionResult {
  selectedKeys: Set<string>;
  mandatoryCoreKeys: string[];
  peKeys: string[];
  softSkillKeys: string[];
  peTotalAvailable: number;
  peTargetCount: number;
  softSkillTotalAvailable: number;
  softSkillTargetCount: number;
  selectedCredits: number;
  remainingElectiveCredits: number;
}

export interface SelectedQuotaStatus {
  mandatoryCoreSelected: number;
  peSelected: number;
  peTarget: number;
  softSkillSelected: number;
  softSkillTarget: number;
  otherElectiveSelected: number;
  totalSelected: number;
}

export interface CurriculumModuleInfo {
  id: string;
  shortTag: string;
  title: string;
  shortTitle: string;
  colorIndex: number;
  courseKeys: string[];
  courseCount: number;
  totalCredits: number;
  totalTchp: number;
  totalEstimatedVnd: number;
  semesters: number[];
}

/**
 * Canonical HUST 2-TC Soft Skill / Social & Entrepreneurship elective pool
 * (students must choose 3 courses = 6 TC, separate from mandatory Technical Writing 3 TC).
 */
export const HUST_SOFT_SKILL_PRIORITY_CODES = [
  "ED3220", // Kỹ năng mềm
  "ED3280", // Tâm lý học ứng dụng
  "EM1180", // Văn hóa kinh doanh và tinh thần khởi nghiệp
  "EM1010", // Quản trị học đại cương
  "ET3262", // Tư duy công nghệ và thiết kế kỹ thuật
  "CH2021", // Đổi mới sáng tạo và khởi nghiệp
  "ME3123", // Thiết kế mỹ thuật công nghiệp
  "ME3124", // Thiết kế quảng bá sản phẩm
  "TEX3123", // Thiết kế mỹ thuật công nghiệp (Dệt May)
  "ED3290", // Tâm lý học tổ chức / bổ trợ
] as const;

const HUST_SOFT_SKILL_BASE_SET = new Set<string>(HUST_SOFT_SKILL_PRIORITY_CODES);

const HUST_TECH_WRITING_BASE_SET = new Set<string>([
  "IT2030",
  "BF2020",
  "EE2023",
  "ET2022",
  "ME2021",
  "PH2020",
  "MI2030",
  "CH2020",
  "ED4090",
  "FL1807",
  "EM1422",
  "EM1722",
  "MSE2024",
]);

/**
 * Diverse default PE picks so new students see 5 familiar sports/courses
 * totaling exact HUST requirement: 5 PE courses = 7.5 TCHP.
 */
export const HUST_PE_PRIORITY_CODES = [
  "PE1014", // Lý luận TDTT
  "PE1024", // Bơi lội
  "PE2101", // Bóng chuyền 1
  "PE2201", // Bóng đá 1
  "PE2301", // Bóng rổ 1
  "PE2401", // Cầu lông 1
  "PE2501", // Bóng bàn 1
  "PE1015", // Thể dục tay không
] as const;

export const HUST_DEFAULT_PE_TARGET = 5;
export const HUST_DEFAULT_SOFT_SKILL_TARGET = 3;

export function getCourseKey(course: CurriculumCourse): string {
  const code = course.courseId?.trim();
  if (code) return code;
  const title = (course.nameVi || "Khác").trim();
  return `TITLE:${title}`;
}

export function getBaseCourseCode(courseId: string | null | undefined): string {
  const code = (courseId ?? "").trim().toUpperCase();
  if (code.length >= 7 && (code.endsWith("E") || code.endsWith("Q"))) {
    return code.slice(0, -1);
  }
  return code;
}

export function isPeCourse(course: CurriculumCourse): boolean {
  const code = (course.courseId ?? "").trim().toUpperCase();
  return code.startsWith("PE");
}

export function isMilitaryCourse(course: CurriculumCourse): boolean {
  const code = (course.courseId ?? "").trim().toUpperCase();
  return (
    course.tchpRule === "military_education_package" || code.startsWith("MIL")
  );
}

export function isTechnicalWritingCourse(course: CurriculumCourse): boolean {
  const base = getBaseCourseCode(course.courseId);
  if (base && HUST_TECH_WRITING_BASE_SET.has(base)) return true;
  const name = `${course.nameVi ?? ""} ${course.nameEn ?? ""}`;
  return /technical writing|academic writing|writing and presentation|viết kỹ thuật|tiếng pháp học thuật/i.test(
    name
  );
}

export function isSoftSkillCandidate(course: CurriculumCourse): boolean {
  if (
    isPeCourse(course) ||
    isMilitaryCourse(course) ||
    isTechnicalWritingCourse(course)
  ) {
    return false;
  }
  const base = getBaseCourseCode(course.courseId);
  if (base && HUST_SOFT_SKILL_BASE_SET.has(base)) {
    return true;
  }
  const sub = (course.subBlock ?? "").toLowerCase();
  if (/kỹ năng mềm|kỹ năng xã hội/.test(sub)) {
    return true;
  }
  const blk = (course.block ?? "").toLowerCase();
  if (blk.includes("bổ trợ") && course.credits > 0 && course.credits <= 2) {
    return true;
  }
  return false;
}

/**
 * Returns the set of courseKeys that belong to the HUST Soft-Skill elective pool
 * (only activated when the program lists >= 3 soft-skill candidates, preventing
 * single core management courses like EM1010 in SEM programs from being treated as a pool).
 */
export function getSoftSkillPoolKeys(courses: CurriculumCourse[]): Set<string> {
  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const c of courses) {
    const key = getCourseKey(c);
    if (seen.has(key)) continue;
    seen.add(key);
    if (isSoftSkillCandidate(c)) {
      candidates.push(key);
    }
  }
  if (candidates.length < HUST_DEFAULT_SOFT_SKILL_TARGET) {
    return new Set<string>();
  }
  return new Set(candidates);
}

/**
 * Build the default tuition selection when opening a program page:
 * 1. All mandatory non-military, non-PE core courses (including Technical Writing).
 * 2. Exactly 5 Physical Education (PE*) courses (mandatory PE first + popular PE electives = 7.5 TCHP).
 * 3. Exactly 3 Soft-Skill / Kiến thức bổ trợ courses (6 TC) when the program has a soft-skill pool.
 */
export function buildDefaultTuitionSelection(
  curriculum: ProgramCurriculum
): DefaultTuitionSelectionResult {
  const uniqueMap = new Map<string, CurriculumCourse>();
  for (const c of curriculum.courses) {
    const key = getCourseKey(c);
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, c);
    }
  }
  const uniqueCourses = Array.from(uniqueMap.values());
  const softSkillPoolSet = getSoftSkillPoolKeys(uniqueCourses);

  const pePool = uniqueCourses.filter(isPeCourse);
  const softSkillPool = uniqueCourses.filter((c) =>
    softSkillPoolSet.has(getCourseKey(c))
  );

  // 1. Mandatory core courses (excluding MIL flat-package, PE*, and Soft-Skill elective pool)
  const mandatoryCoreKeys: string[] = [];
  for (const c of uniqueCourses) {
    const key = getCourseKey(c);
    if (
      c.mandatory &&
      !isMilitaryCourse(c) &&
      !isPeCourse(c) &&
      !softSkillPoolSet.has(key)
    ) {
      mandatoryCoreKeys.push(key);
    }
  }

  // 2. Physical Education: fill to exact 5 courses (mandatory PE first, then priority PE electives)
  const peTargetCount =
    pePool.length > 0 ? Math.min(HUST_DEFAULT_PE_TARGET, pePool.length) : 0;
  const peKeys: string[] = [];
  const pePickedSet = new Set<string>();

  const pushPe = (c: CurriculumCourse) => {
    if (peKeys.length >= peTargetCount) return;
    const key = getCourseKey(c);
    if (pePickedSet.has(key)) return;
    pePickedSet.add(key);
    peKeys.push(key);
  };

  for (const c of pePool) {
    if (c.mandatory) pushPe(c);
  }
  for (const prefCode of HUST_PE_PRIORITY_CODES) {
    const match = pePool.find(
      (c) => getBaseCourseCode(c.courseId) === prefCode
    );
    if (match) pushPe(match);
  }
  for (const c of pePool) {
    pushPe(c);
  }

  // 3. Soft Skills: pick 3 representative courses (6 TC) from the soft-skill pool
  const softSkillTargetCount =
    softSkillPool.length >= HUST_DEFAULT_SOFT_SKILL_TARGET
      ? HUST_DEFAULT_SOFT_SKILL_TARGET
      : 0;
  const softSkillKeys: string[] = [];
  const softPickedSet = new Set<string>();

  const pushSoft = (c: CurriculumCourse) => {
    if (softSkillKeys.length >= softSkillTargetCount) return;
    const key = getCourseKey(c);
    if (softPickedSet.has(key)) return;
    softPickedSet.add(key);
    softSkillKeys.push(key);
  };

  for (const prefCode of HUST_SOFT_SKILL_PRIORITY_CODES) {
    const match = softSkillPool.find(
      (c) => getBaseCourseCode(c.courseId) === prefCode
    );
    if (match) pushSoft(match);
  }
  for (const c of softSkillPool) {
    pushSoft(c);
  }

  const selectedKeys = new Set<string>([
    ...mandatoryCoreKeys,
    ...peKeys,
    ...softSkillKeys,
  ]);

  // Fallback for programs without mandatory flags (e.g. partial external catalog)
  if (selectedKeys.size === 0) {
    let accCredits = 0;
    for (const c of uniqueCourses) {
      if (isMilitaryCourse(c)) continue;
      if (
        accCredits + c.credits > curriculum.totalCredits &&
        selectedKeys.size >= 4
      ) {
        break;
      }
      selectedKeys.add(getCourseKey(c));
      accCredits += c.credits;
    }
  }

  let selectedCredits = 0;
  for (const c of uniqueCourses) {
    if (selectedKeys.has(getCourseKey(c))) {
      selectedCredits += c.credits;
    }
  }
  const roundedCredits = Math.round(selectedCredits * 10) / 10;
  const remainingElectiveCredits = Math.max(
    0,
    Math.round((curriculum.totalCredits - roundedCredits) * 10) / 10
  );

  return {
    selectedKeys,
    mandatoryCoreKeys,
    peKeys,
    softSkillKeys,
    peTotalAvailable: pePool.length,
    peTargetCount,
    softSkillTotalAvailable: softSkillPool.length,
    softSkillTargetCount,
    selectedCredits: roundedCredits,
    remainingElectiveCredits,
  };
}

export function countSelectedQuotas(
  uniqueCourses: CurriculumCourse[],
  selectedIds: Set<string>,
  defaultMeta: Pick<
    DefaultTuitionSelectionResult,
    "peTargetCount" | "softSkillTargetCount"
  >
): SelectedQuotaStatus {
  const softSkillPoolSet = getSoftSkillPoolKeys(uniqueCourses);
  let mandatoryCoreSelected = 0;
  let peSelected = 0;
  let softSkillSelected = 0;
  let otherElectiveSelected = 0;

  for (const c of uniqueCourses) {
    const key = getCourseKey(c);
    if (!selectedIds.has(key)) continue;
    if (isPeCourse(c)) {
      peSelected += 1;
    } else if (softSkillPoolSet.has(key)) {
      softSkillSelected += 1;
    } else if (c.mandatory && !isMilitaryCourse(c)) {
      mandatoryCoreSelected += 1;
    } else if (!isMilitaryCourse(c)) {
      otherElectiveSelected += 1;
    }
  }

  return {
    mandatoryCoreSelected,
    peSelected,
    peTarget: defaultMeta.peTargetCount,
    softSkillSelected,
    softSkillTarget: defaultMeta.softSkillTargetCount,
    otherElectiveSelected,
    totalSelected:
      mandatoryCoreSelected +
      peSelected +
      softSkillSelected +
      otherElectiveSelected,
  };
}

const NOISE_SUBBLOCK_RE =
  /^\||^ghi chú|^note\b|^tự chọn$|^bắt buộc\b|^tự chọn thể dục|^a\.\s*với sinh viên|kỹ năng mềm|kỹ năng xã hội|^internship program|^thực tập|^đồ án|^khóa luận|^luận văn|^b4\.|^i\.4\.|^ii\.11\./i;

const EXPLICIT_MODULE_SUBBLOCK_RE =
  /mô[\s-]*đun|module|concentration|định hướng chuyên sâu|ngoại ngữ ii|major electives|free electives/i;

export function normalizeModuleLabel(rawSubBlock: string): {
  title: string;
  shortTag: string;
  shortTitle: string;
} | null {
  const trimmed = rawSubBlock.trim();
  if (!trimmed || NOISE_SUBBLOCK_RE.test(trimmed)) {
    return null;
  }

  // Strip leading structural prefixes like "B3-1.", "B3.1.", "II.10.2."
  let cleaned = trimmed
    .replace(/^(?:[A-Z]\d+(?:[.-]\d+)?|II\.\d+(?:\.\d+)?)\.\s*/i, "")
    .replace(/\bMô đun:\s*Mô đun:/gi, "Mô đun:")
    .replace(/\s+Modul\s*\d+\s*:.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  // Normalize "Tự chọn định hướng/Concentration 1- Accounting" -> "Concentration 1: Accounting"
  const concMatch = cleaned.match(
    /(?:tự chọn định hướng\s*\/\s*)?concentration\s*(\d+)\s*[-–:]?\s*(.*)/i
  );
  if (concMatch) {
    const num = concMatch[1];
    const rest = concMatch[2].trim();
    const title = rest
      ? `Định hướng ${num}: ${rest}`
      : `Định hướng ${num} (Concentration ${num})`;
    return {
      title,
      shortTag: `ĐH ${num}`,
      shortTitle: rest || `Concentration ${num}`,
    };
  }

  // Normalize "Mô đun 1: ...", "Module 2: ...", "Mô đun 1.2: ...", "Mô đun: ..."
  const modNumMatch = cleaned.match(
    /^(?:mô[\s-]*đun|module)\s*(\d+(?:\.\d+)?)\s*[-–:]?\s*(.*)$/i
  );
  if (modNumMatch) {
    const num = modNumMatch[1];
    const rest = modNumMatch[2]
      .replace(/^định hướng\s+/i, "")
      .trim();
    const title = rest ? `Mô đun ${num}: ${rest}` : `Mô đun ${num}`;
    return {
      title,
      shortTag: `MĐ ${num}`,
      shortTitle: rest || `Mô đun ${num}`,
    };
  }

  const modNamedMatch = cleaned.match(/^(?:mô[\s-]*đun|module)\s*[:–-]\s*(.+)$/i);
  if (modNamedMatch) {
    const rest = modNamedMatch[1].trim();
    return {
      title: `Mô đun: ${rest}`,
      shortTag: "Mô đun",
      shortTitle: rest,
    };
  }

  // Fallback for named tracks like "Ngoại ngữ II", "Major electives", "Free Electives"
  cleaned = cleaned.replace(/^định hướng\s*/i, "").trim();
  if (!cleaned) return null;
  return {
    title: cleaned,
    shortTag: "Định hướng",
    shortTitle: cleaned,
  };
}

/**
 * Extract structured Specialization Modules / Concentrations across a curriculum
 * so both "Theo Học kỳ" and "Theo Nhóm học phần" views can highlight them consistently.
 */
export function extractCurriculumModules(curriculum: ProgramCurriculum): {
  modules: CurriculumModuleInfo[];
  moduleByCourseKey: Map<string, CurriculumModuleInfo>;
} {
  const uniqueCourses: CurriculumCourse[] = [];
  const seenKeys = new Set<string>();
  for (const c of curriculum.courses) {
    const key = getCourseKey(c);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueCourses.push(c);
    }
  }

  const softSkillPoolSet = getSoftSkillPoolKeys(uniqueCourses);
  const grouped = new Map<
    string,
    {
      title: string;
      shortTag: string;
      shortTitle: string;
      courses: CurriculumCourse[];
    }
  >();

  for (const c of uniqueCourses) {
    const key = getCourseKey(c);
    if (isPeCourse(c) || isMilitaryCourse(c) || softSkillPoolSet.has(key)) {
      continue;
    }
    const rawSub = (c.subBlock ?? "").trim();
    if (!rawSub || !EXPLICIT_MODULE_SUBBLOCK_RE.test(rawSub)) {
      continue;
    }
    const norm = normalizeModuleLabel(rawSub);
    if (!norm) continue;

    const mapKey = norm.title.toLowerCase();
    const existing = grouped.get(mapKey);
    if (existing) {
      existing.courses.push(c);
    } else {
      grouped.set(mapKey, {
        title: norm.title,
        shortTag: norm.shortTag,
        shortTitle: norm.shortTitle,
        courses: [c],
      });
    }
  }

  const modules: CurriculumModuleInfo[] = [];
  const moduleByCourseKey = new Map<string, CurriculumModuleInfo>();

  let idx = 0;
  for (const [, value] of grouped.entries()) {
    let totalCredits = 0;
    let totalTchp = 0;
    let totalEstimatedVnd = 0;
    const semSet = new Set<number>();
    const courseKeys: string[] = [];

    for (const c of value.courses) {
      courseKeys.push(getCourseKey(c));
      totalCredits += c.credits;
      totalTchp += c.tchp;
      totalEstimatedVnd += c.estimatedTuitionVnd;
      if (typeof c.semester === "number" && c.semester > 0) {
        semSet.add(c.semester);
      }
    }

    const shortTag =
      value.shortTag === "Mô đun" || value.shortTag === "Định hướng"
        ? `MĐ ${idx + 1}`
        : value.shortTag;

    const info: CurriculumModuleInfo = {
      id: `mod-${idx + 1}`,
      shortTag,
      title: value.title,
      shortTitle: value.shortTitle,
      colorIndex: idx % 6,
      courseKeys,
      courseCount: value.courses.length,
      totalCredits: Math.round(totalCredits * 10) / 10,
      totalTchp: Math.round(totalTchp * 10) / 10,
      totalEstimatedVnd,
      semesters: Array.from(semSet).sort((a, b) => a - b),
    };
    modules.push(info);
    for (const ck of courseKeys) {
      moduleByCourseKey.set(ck, info);
    }
    idx += 1;
  }

  return { modules, moduleByCourseKey };
}

export function parseCreditBreakdown(
  creditInfo: string
): CreditBreakdown | null {
  const match = creditInfo.match(
    /(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\)/
  );
  if (!match) return null;
  return {
    credits: Number(match[1]),
    lt: Number(match[2]),
    bt: Number(match[3]),
    tn: Number(match[4]),
    selfStudy: Number(match[5]),
  };
}

function summarizeGroup(
  id: string,
  title: string,
  subtitle: string,
  courses: CurriculumCourse[],
  requiredCredits: number | null = null
): CourseGroup {
  let totalCredits = 0;
  let totalTchp = 0;
  let totalEstimatedVnd = 0;
  let mandatoryCredits = 0;
  let electiveCredits = 0;

  for (const c of courses) {
    totalCredits += c.credits;
    totalTchp += c.tchp;
    totalEstimatedVnd += c.estimatedTuitionVnd;
    if (c.mandatory) {
      mandatoryCredits += c.credits;
    } else {
      electiveCredits += c.credits;
    }
  }

  return {
    id,
    title,
    subtitle,
    courseCount: courses.length,
    totalCredits: Math.round(totalCredits * 10) / 10,
    totalTchp: Math.round(totalTchp * 10) / 10,
    totalEstimatedVnd,
    requiredCredits,
    mandatoryCredits: Math.round(mandatoryCredits * 10) / 10,
    electiveCredits: Math.round(electiveCredits * 10) / 10,
    courses,
  };
}

export function buildCourseSubGroups(
  courses: CurriculumCourse[],
  options?: {
    softSkillPoolSet?: Set<string>;
    moduleByCourseKey?: Map<string, CurriculumModuleInfo>;
  }
): CourseSubGroup[] | undefined {
  const softSkillPoolSet = options?.softSkillPoolSet ?? new Set<string>();
  const moduleByCourseKey =
    options?.moduleByCourseKey ?? new Map<string, CurriculumModuleInfo>();

  const hasSoftSkillsHere = courses.some((c) =>
    softSkillPoolSet.has(getCourseKey(c))
  );
  const hasModulesHere = courses.some((c) =>
    moduleByCourseKey.has(getCourseKey(c))
  );
  const hasPeHere = courses.some(isPeCourse);
  const withSub = courses.filter(
    (c) => c.subBlock && c.subBlock.trim().length > 0
  );

  if (
    !hasModulesHere &&
    !hasSoftSkillsHere &&
    withSub.length === 0
  ) {
    return undefined;
  }

  const map = new Map<string, CourseSubGroup>();
  const addToSub = (
    key: string,
    meta: Omit<CourseSubGroup, "courses">,
    course: CurriculumCourse
  ) => {
    const existing = map.get(key);
    if (existing) {
      existing.courses.push(course);
    } else {
      map.set(key, { ...meta, courses: [course] });
    }
  };

  for (const c of courses) {
    const cKey = getCourseKey(c);

    // 1. Recognized Specialization Module
    const mod = moduleByCourseKey.get(cKey);
    if (mod) {
      addToSub(
        `mod:${mod.id}`,
        {
          id: mod.id,
          title: mod.title,
          shortTag: mod.shortTag,
          kind: "module",
          colorIndex: mod.colorIndex,
          moduleId: mod.id,
        },
        c
      );
      continue;
    }

    // 2. Soft-Skill Elective Pool (separated clearly from Technical Writing or Specialization Modules)
    if (softSkillPoolSet.has(cKey)) {
      addToSub(
        "soft-skills",
        {
          id: "soft-skills",
          title:
            "Kỹ năng mềm & Kiến thức bổ trợ tự chọn (Bắt buộc chọn đủ 3 HP = 6 TC)",
          shortTag: "Kỹ năng mềm",
          kind: "soft_skills",
        },
        c
      );
      continue;
    }

    // 3. PE Mandatory vs PE Electives
    if (hasPeHere && isPeCourse(c)) {
      const isMandPe = c.mandatory;
      addToSub(
        isMandPe ? "pe-mand" : "pe-elective",
        {
          id: isMandPe ? "pe-mand" : "pe-elective",
          title: isMandPe
            ? "Giáo dục thể chất bắt buộc"
            : "Tự chọn Thể dục (Chọn đủ tổng 5 HP GDTC để tốt nghiệp)",
          shortTag: isMandPe ? "Bắt buộc" : "Tự chọn GDTC",
          kind: "pe",
        },
        c
      );
      continue;
    }

    // 4. General / clean subBlock fallback
    const rawSub = (c.subBlock ?? "").trim();
    const isNoise =
      !rawSub ||
      rawSub.startsWith("|") ||
      /^ghi chú/i.test(rawSub) ||
      /^tự chọn$/i.test(rawSub);
    const label = isNoise
      ? isTechnicalWritingCourse(c)
        ? "Kỹ năng viết & trình bày kỹ thuật (Bắt buộc)"
        : "Học phần chung trong khối"
      : rawSub;
    addToSub(
      `gen:${label.toLowerCase()}`,
      {
        id: `gen-${map.size + 1}`,
        title: label,
        kind: "general",
      },
      c
    );
  }

  // Allow single subGroup if it's a recognized Module or Soft-Skills group so users see the label clearly
  if (map.size <= 1) {
    const only = Array.from(map.values())[0];
    if (!only || (only.kind !== "module" && only.kind !== "soft_skills")) {
      return undefined;
    }
  }

  return Array.from(map.values());
}

function cleanBlockTitle(rawBlock: string): string {
  return rawBlock
    .replace(/\s*\d+\s*HP\s*·\s*\d+(?:\.\d+)?\s*TC\s*$/i, "")
    .replace(/\s+\d+\s*TC\s*$/i, "")
    .trim();
}

function classifyByPrefix(
  course: CurriculumCourse,
  schoolCode: SchoolCode
): { key: string; title: string; order: number } {
  const code = (course.courseId ?? "").trim().toUpperCase();
  const title = (course.nameVi ?? "").toLowerCase();

  if (
    course.tchpRule === "military_education_package" ||
    code.startsWith("MIL") ||
    /quốc phòng|quân sự/.test(title)
  ) {
    return {
      key: "pe-mil",
      title: "Giáo dục Thể chất & Quốc phòng – An ninh",
      order: 2,
    };
  }
  if (code.startsWith("PE") || /thể dục|thể chất|bơi lội/.test(title)) {
    return {
      key: "pe-mil",
      title: "Giáo dục Thể chất & Quốc phòng – An ninh",
      order: 2,
    };
  }
  if (
    code.startsWith("SSH") ||
    code === "EM1170" ||
    code === "EM1180" ||
    code.startsWith("LAW") ||
    /đường lối|chủ nghĩa mác|tư tưởng hồ chí minh|pháp luật đại cương/.test(
      title
    )
  ) {
    return {
      key: "llct-law",
      title: "Lý luận chính trị & Pháp luật đại cương",
      order: 1,
    };
  }
  if (
    code.startsWith("MI") ||
    code.startsWith("PH") ||
    code.startsWith("CH10") ||
    code === "IT1110" ||
    code === "IT1140" ||
    code.startsWith("ED32") ||
    (!code &&
      /^(giải tích|đại số|toán|vật lý|hóa học đại cương|hóa học [12])/.test(
        title
      ))
  ) {
    return {
      key: "basic-science",
      title: "Toán, Tin học & Khoa học cơ bản",
      order: 3,
    };
  }
  if (
    schoolCode !== "sofl" &&
    (code.startsWith("FL") ||
      code.startsWith("JP") ||
      code.startsWith("FR") ||
      code.startsWith("ENG") ||
      (!code && /^tiếng (anh|nhật|pháp|trung|hàn)/.test(title)))
  ) {
    return {
      key: "foreign-lang",
      title: "Ngoại ngữ tăng cường / Bắt buộc",
      order: 4,
    };
  }
  if (
    /đồ án tốt nghiệp|thực tập|khóa luận|capstone|thesis/i.test(
      course.nameVi
    ) ||
    /^(IT49|EE49|ET49|ME49|BF49|EM49|MI49|CH49|FL49)/i.test(code)
  ) {
    return {
      key: "thesis-internship",
      title: "Thực tập kỹ thuật & Đồ án / Khóa luận tốt nghiệp",
      order: 6,
    };
  }
  return {
    key: "major-core",
    title: "Cơ sở ngành, Chuyên ngành & Tự chọn định hướng",
    order: 5,
  };
}

export function groupCurriculumCourses(curriculum: ProgramCurriculum): {
  hasSemesterPlan: boolean;
  semesterGroups: CourseGroup[];
  knowledgeBlockGroups: CourseGroup[];
  modules: CurriculumModuleInfo[];
  moduleByCourseKey: Map<string, CurriculumModuleInfo>;
  softSkillPoolKeys: Set<string>;
} {
  const softSkillPoolKeys = getSoftSkillPoolKeys(curriculum.courses);
  const { modules, moduleByCourseKey } = extractCurriculumModules(curriculum);

  const semesterKeys = Object.keys(curriculum.coursesBySemester || {});
  const numericSemesters = semesterKeys
    .filter((k) => /^\d+$/.test(k))
    .sort((a, b) => Number(a) - Number(b));

  const hasSemesterPlan = numericSemesters.length > 0;
  const semesterGroups: CourseGroup[] = [];

  for (const semKey of numericSemesters) {
    const list = curriculum.coursesBySemester[semKey] ?? [];
    if (list.length > 0) {
      semesterGroups.push(
        summarizeGroup(
          `sem-${semKey}`,
          `Học kỳ ${semKey}`,
          `${list.length} học phần theo kế hoạch chuẩn`,
          list
        )
      );
    }
  }

  const unassigned = curriculum.coursesBySemester["unassigned"] ?? [];
  if (unassigned.length > 0) {
    const unassignedGroup = summarizeGroup(
      "sem-unassigned",
      hasSemesterPlan
        ? "Học phần chung / Tự chọn / Chưa gắn học kỳ"
        : "Toàn bộ danh mục học phần",
      hasSemesterPlan
        ? "Bao gồm GDTC (tự chọn đủ 5 HP), Kỹ năng mềm (chọn 3 HP), GDQP-AN hoặc các Mô-đun tự chọn"
        : "Chương trình gốc chưa cố định phân kỳ học kỳ",
      unassigned
    );
    const subGroups = buildCourseSubGroups(unassigned, {
      softSkillPoolSet: softSkillPoolKeys,
      moduleByCourseKey,
    });
    if (subGroups) {
      unassignedGroup.subGroups = subGroups;
    }
    semesterGroups.push(unassignedGroup);
  }

  // Group by explicit block if mostly populated, otherwise deterministic prefix classification
  const coursesWithExplicitBlock = curriculum.courses.filter(
    (c) => c.block && c.block.trim().length > 0
  );
  const useExplicitBlocks =
    coursesWithExplicitBlock.length >= curriculum.courses.length * 0.6;

  const blockMap = new Map<
    string,
    { title: string; order: number; courses: CurriculumCourse[] }
  >();

  curriculum.courses.forEach((course, idx) => {
    if (useExplicitBlocks) {
      const cleaned =
        cleanBlockTitle(course.block) || "Khối học phần bổ sung / khác";
      const key = `block-${cleaned}`;
      const existing = blockMap.get(key);
      if (existing) {
        existing.courses.push(course);
      } else {
        blockMap.set(key, { title: cleaned, order: idx, courses: [course] });
      }
    } else {
      const classified = classifyByPrefix(course, curriculum.schoolCode);
      const existing = blockMap.get(classified.key);
      if (existing) {
        existing.courses.push(course);
      } else {
        blockMap.set(classified.key, {
          title: classified.title,
          order: classified.order,
          courses: [course],
        });
      }
    }
  });

  const kbMetaByTitle = new Map<string, number | null>();
  for (const kb of curriculum.knowledgeBlocks ?? []) {
    kbMetaByTitle.set(cleanBlockTitle(kb.title), kb.requiredCredits);
  }

  const knowledgeBlockGroups = Array.from(blockMap.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([key, value]) => {
      const reqCr =
        kbMetaByTitle.get(value.title) ??
        value.courses.find((c) => typeof c.requiredBlockCredits === "number")
          ?.requiredBlockCredits ??
        null;
      const group = summarizeGroup(
        key,
        value.title,
        `${value.courses.length} học phần trong khối`,
        value.courses,
        reqCr
      );
      const subGroups = buildCourseSubGroups(value.courses, {
        softSkillPoolSet: softSkillPoolKeys,
        moduleByCourseKey,
      });
      if (subGroups) {
        group.subGroups = subGroups;
      }
      return group;
    });

  return {
    hasSemesterPlan,
    semesterGroups,
    knowledgeBlockGroups,
    modules,
    moduleByCourseKey,
    softSkillPoolKeys,
  };
}

export function calculateSelectedTuition(
  courses: CurriculumCourse[],
  selectedCourseIds: Set<string>,
  options: {
    studyMultiplier: StudyMultiplierOption;
    includePartnerFeeSemester: boolean;
    partnerFeePerYearVnd: number;
    majorUnitPriceVnd: number;
  }
): TuitionCalculationResult {
  let selectedCount = 0;
  let totalCredits = 0;
  let totalTchp = 0;
  let baseTuitionVnd = 0;
  let generalEdCount = 0;
  let majorCourseCount = 0;
  let militaryPackageCount = 0;

  for (const course of courses) {
    if (!selectedCourseIds.has(getCourseKey(course))) continue;
    selectedCount += 1;
    totalCredits += course.credits;
    totalTchp += course.tchp;
    baseTuitionVnd += course.estimatedTuitionVnd;

    if (course.tchpRule === "military_education_package") {
      militaryPackageCount += 1;
    } else if (
      course.unitPriceVnd > 0 &&
      course.unitPriceVnd < options.majorUnitPriceVnd
    ) {
      generalEdCount += 1;
    } else {
      majorCourseCount += 1;
    }
  }

  const adjustedCourseTuitionVnd = Math.round(
    baseTuitionVnd * options.studyMultiplier
  );
  const partnerFeeVnd =
    options.includePartnerFeeSemester && options.partnerFeePerYearVnd > 0
      ? Math.round(options.partnerFeePerYearVnd / 2)
      : 0;

  return {
    selectedCount,
    totalCredits: Math.round(totalCredits * 10) / 10,
    totalTchp: Math.round(totalTchp * 10) / 10,
    baseTuitionVnd,
    adjustedCourseTuitionVnd,
    partnerFeeVnd,
    grandTotalVnd: adjustedCourseTuitionVnd + partnerFeeVnd,
    generalEdCount,
    majorCourseCount,
    militaryPackageCount,
  };
}

export function computeTchpFromHours(params: {
  credits: number;
  lt: number;
  bt: number;
  tn: number;
  specialType:
    | "normal"
    | "courseProject"
    | "graduationThesis"
    | "internship"
    | "graduationInternship"
    | "specializedLab"
    | "physicalEducation";
}): { tchp: number; formulaText: string } {
  const { credits, lt, bt, tn, specialType } = params;
  const roundHalf = (n: number) => Math.round(n * 2) / 2;

  switch (specialType) {
    case "physicalEducation":
      return { tchp: 1.5, formulaText: "Mức cố định GDTC = 1,5 TCHP" };
    case "courseProject":
      return {
        tchp: roundHalf(credits * 2.0),
        formulaText: `${credits} TCHT × 2,0 (Đồ án môn học)`,
      };
    case "graduationThesis":
      return {
        tchp: roundHalf(credits * 2.5),
        formulaText: `${credits} TCHT × 2,5 (Đồ án/Khóa luận TN)`,
      };
    case "internship":
      return {
        tchp: roundHalf(credits * 2.0),
        formulaText: `${credits} TCHT × 2,0 (Thực tập kỹ thuật)`,
      };
    case "graduationInternship":
      return {
        tchp: roundHalf(credits * 2.5),
        formulaText: `${credits} TCHT × 2,5 (Thực tập tốt nghiệp)`,
      };
    case "specializedLab":
      return {
        tchp: roundHalf(credits * 3.0),
        formulaText: `${credits} TCHT × 3,0 (Thí nghiệm chuyên ngành)`,
      };
    default: {
      const raw = lt * 1.0 + bt * 1.0 + tn * 1.5;
      const tchp = raw > 0 ? roundHalf(raw) : credits;
      return {
        tchp,
        formulaText:
          raw > 0
            ? `${lt}×1,0 (LT) + ${bt}×1,0 (BT) + ${tn}×1,5 (TN/TH)`
            : `${credits} TCHT × 1,0`,
      };
    }
  }
}
