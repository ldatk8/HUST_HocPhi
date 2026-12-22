import type {
  CurriculumCourse,
  ProgramCurriculum,
  SchoolCode,
} from "@/types/hust";

export interface CourseSubGroup {
  title: string;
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

export function getCourseKey(course: CurriculumCourse): string {
  const code = course.courseId?.trim();
  if (code) return code;
  const title = (course.nameVi || "Khác").trim();
  return `TITLE:${title}`;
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
  courses: CurriculumCourse[]
): CourseSubGroup[] | undefined {
  const withSub = courses.filter((c) => c.subBlock && c.subBlock.trim().length > 0);
  if (withSub.length === 0) return undefined;

  const map = new Map<string, CurriculumCourse[]>();
  for (const c of courses) {
    const key = (c.subBlock ?? "").trim() || "Học phần chung trong khối";
    const list = map.get(key);
    if (list) {
      list.push(c);
    } else {
      map.set(key, [c]);
    }
  }
  if (map.size <= 1) return undefined;

  return Array.from(map.entries()).map(([title, list]) => ({
    title,
    courses: list,
  }));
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
    /đường lối|chủ nghĩa mác|tư tưởng hồ chí minh|pháp luật đại cương/.test(title)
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
    (!code && /^(giải tích|đại số|toán|vật lý|hóa học đại cương|hóa học [12])/.test(title))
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
    /đồ án tốt nghiệp|thực tập|khóa luận|capstone|thesis/i.test(course.nameVi) ||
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
} {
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
    semesterGroups.push(
      summarizeGroup(
        "sem-unassigned",
        hasSemesterPlan
          ? "Học phần chung / Tự chọn / Chưa gắn học kỳ"
          : "Toàn bộ danh mục học phần",
        hasSemesterPlan
          ? "Bao gồm GDQP-AN, GDTC hoặc các môn tự chọn linh hoạt"
          : "Chương trình gốc chưa cố định phân kỳ học kỳ",
        unassigned
      )
    );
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
      const cleaned = cleanBlockTitle(course.block) || "Khối học phần bổ sung / khác";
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
      const subGroups = buildCourseSubGroups(value.courses);
      if (subGroups) {
        group.subGroups = subGroups;
      }
      return group;
    });

  return {
    hasSemesterPlan,
    semesterGroups,
    knowledgeBlockGroups,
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
