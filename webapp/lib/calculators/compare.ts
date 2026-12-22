import { getCourseKey, groupCurriculumCourses } from "@/lib/calculators/tuition";
import { normalizeVietnameseSearch } from "@/lib/formatters";
import type { CurriculumCourse, ProgramCurriculum } from "@/types/hust";

export type CompareMode = "semester" | "group";
export type CompareCourseFilter = "all" | "shared" | "unique";

export interface CompareGroupCell {
  programCode: string;
  courseCount: number;
  totalCredits: number;
  totalTchp: number;
  totalTuitionVnd: number;
  mandatoryCredits: number;
  electiveCredits: number;
  courses: CurriculumCourse[];
}

export interface CompareRow {
  rowKey: string;
  title: string;
  subtitle?: string;
  order: number;
  cells: CompareGroupCell[];
  sharedCourseIdsInRow: string[];
}

export interface CourseOverlapStats {
  sharedAllIds: Set<string>;
  sharedAnyIds: Set<string>;
  totalUnionCount: number;
  sharedAllCount: number;
  sharedAnyCount: number;
  jaccardPercent: number;
  uniqueCountByCode: Record<string, number>;
  sharedCountByCode: Record<string, number>;
}

export type CanonicalGroupKey =
  | "llct-law"
  | "pe-mil"
  | "basic-science"
  | "foreign-lang"
  | "major-core"
  | "elective-module"
  | "support-soft"
  | "thesis-internship";

const CANONICAL_GROUP_META: Record<
  CanonicalGroupKey,
  { title: string; subtitle: string; order: number }
> = {
  "llct-law": {
    title: "Lý luận chính trị & Pháp luật đại cương",
    subtitle: "Triết học, KTCT, CNXHKH, Lịch sử Đảng, Tư tưởng HCM, Pháp luật",
    order: 1,
  },
  "pe-mil": {
    title: "Giáo dục Thể chất & Quốc phòng – An ninh",
    subtitle: "Học phần thể chất (PE*) và quân sự (MIL*)",
    order: 2,
  },
  "foreign-lang": {
    title: "Ngoại ngữ tăng cường / Bắt buộc",
    subtitle: "Tiếng Anh, Tiếng Nhật, Tiếng Pháp, Tiếng Đức...",
    order: 3,
  },
  "basic-science": {
    title: "Toán, Tin học & Khoa học cơ bản",
    subtitle: "Giải tích, Đại số, Xác suất, Vật lý, Hóa học, Nhập môn lập trình",
    order: 4,
  },
  "support-soft": {
    title: "Kiến thức bổ trợ & Kỹ năng mềm",
    subtitle: "Kỹ năng mềm, Tâm lý học, Quản trị, Khởi nghiệp, Tư duy thiết kế",
    order: 5,
  },
  "major-core": {
    title: "Cơ sở ngành & Cốt lõi ngành",
    subtitle: "Các học phần nền tảng chuyên môn bắt buộc",
    order: 6,
  },
  "elective-module": {
    title: "Mô-đun chuyên ngành & Tự chọn định hướng",
    subtitle: "Các môn tự chọn, chuyên sâu theo hướng nghề nghiệp",
    order: 7,
  },
  "thesis-internship": {
    title: "Thực tập kỹ thuật & Đồ án / Khóa luận tốt nghiệp",
    subtitle: "Thực tập doanh nghiệp, Project cuối khóa, ĐATN / KLTN",
    order: 8,
  },
};

function classifyCanonicalGroup(
  course: CurriculumCourse,
  schoolCode: string
): CanonicalGroupKey {
  const code = (course.courseId ?? "").trim().toUpperCase();
  const blockNorm = normalizeVietnameseSearch(course.block ?? "");
  const nameNorm = normalizeVietnameseSearch(course.nameVi ?? "");

  if (
    course.tchpRule === "graduation_thesis_2.5x" ||
    course.tchpRule === "internship_2.0x" ||
    /tot nghiep|thuc tap|khoa luan|capstone|thesis/.test(nameNorm) ||
    /tot nghiep|thuc tap|work placement|internship/.test(blockNorm)
  ) {
    return "thesis-internship";
  }

  if (
    course.tchpRule === "military_education_package" ||
    course.tchpRule === "physical_education_1.5x" ||
    code.startsWith("MIL") ||
    code.startsWith("PE") ||
    /quoc phong|quan su|the chat|the duc|boi loi/.test(blockNorm) ||
    /quoc phong|quan su|the duc|the chat/.test(nameNorm)
  ) {
    return "pe-mil";
  }

  if (
    code.startsWith("SSH") ||
    code === "EM1170" ||
    code.startsWith("LAW") ||
    /ly luan chinh tri|phap luat dai cuong|laws and politics/.test(blockNorm) ||
    /triet hoc mac|kinh te chinh tri|chu nghia xa hoi|lich su dang|tu tuong ho chi minh|phap luat dai cuong/.test(
      nameNorm
    )
  ) {
    return "llct-law";
  }

  if (
    schoolCode !== "sofl" &&
    (code.startsWith("FL") ||
      code.startsWith("JP") ||
      code.startsWith("FR") ||
      code.startsWith("GE") ||
      code.startsWith("ENG") ||
      /ngoai ngu|tieng anh|tieng nhat|tieng phap|english|japanese/.test(
        blockNorm
      ))
  ) {
    return "foreign-lang";
  }

  if (
    /bo tro|ky nang mem|khoi nghiep|soft skill/.test(blockNorm) ||
    ["ED3220", "ED3280", "EM1010", "EM1180", "ET3262", "IT2030", "TEX3123"].includes(
      code
    )
  ) {
    return "support-soft";
  }

  if (
    /toan va khoa hoc co ban|khoa hoc co ban|mathematics|basic science/.test(
      blockNorm
    ) ||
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
    return "basic-science";
  }

  if (
    !course.mandatory ||
    /mo dun|module|tu chon|dinh huong|elective/.test(blockNorm)
  ) {
    if (!course.mandatory) return "elective-module";
  }

  return "major-core";
}

function summarizeCell(
  programCode: string,
  courses: CurriculumCourse[]
): CompareGroupCell {
  let totalCredits = 0;
  let totalTchp = 0;
  let totalTuitionVnd = 0;
  let mandatoryCredits = 0;
  let electiveCredits = 0;

  for (const c of courses) {
    totalCredits += c.credits;
    totalTchp += c.tchp;
    totalTuitionVnd += c.estimatedTuitionVnd;
    if (c.mandatory) mandatoryCredits += c.credits;
    else electiveCredits += c.credits;
  }

  return {
    programCode,
    courseCount: courses.length,
    totalCredits: Math.round(totalCredits * 10) / 10,
    totalTchp: Math.round(totalTchp * 10) / 10,
    totalTuitionVnd: Math.round(totalTuitionVnd),
    mandatoryCredits: Math.round(mandatoryCredits * 10) / 10,
    electiveCredits: Math.round(electiveCredits * 10) / 10,
    courses,
  };
}

export function computeCourseOverlap(
  curricula: ProgramCurriculum[]
): CourseOverlapStats {
  const keySets = curricula.map((curr) => {
    const set = new Set<string>();
    for (const c of curr.courses) {
      set.add(getCourseKey(c).toUpperCase());
    }
    return set;
  });

  const freq = new Map<string, number>();
  for (const set of keySets) {
    for (const k of set) {
      freq.set(k, (freq.get(k) ?? 0) + 1);
    }
  }

  const n = curricula.length;
  const sharedAllIds = new Set<string>();
  const sharedAnyIds = new Set<string>();

  for (const [k, count] of freq.entries()) {
    if (count >= 2) sharedAnyIds.add(k);
    if (n >= 2 && count === n) sharedAllIds.add(k);
  }

  const uniqueCountByCode: Record<string, number> = {};
  const sharedCountByCode: Record<string, number> = {};

  curricula.forEach((curr, idx) => {
    let unique = 0;
    let shared = 0;
    for (const k of keySets[idx]) {
      if ((freq.get(k) ?? 0) >= 2) shared += 1;
      else unique += 1;
    }
    uniqueCountByCode[curr.programCode] = unique;
    sharedCountByCode[curr.programCode] = shared;
  });

  const totalUnionCount = freq.size;
  const jaccardPercent =
    totalUnionCount > 0 && n >= 2
      ? Math.round((sharedAnyIds.size / totalUnionCount) * 100)
      : 0;

  return {
    sharedAllIds,
    sharedAnyIds,
    totalUnionCount,
    sharedAllCount: sharedAllIds.size,
    sharedAnyCount: sharedAnyIds.size,
    jaccardPercent,
    uniqueCountByCode,
    sharedCountByCode,
  };
}

export function alignCurriculaBySemester(
  curricula: ProgramCurriculum[]
): CompareRow[] {
  const groupedPerProgram = curricula.map((c) => groupCurriculumCourses(c));

  const rowMap = new Map<
    string,
    { title: string; subtitle: string; order: number; byCode: Map<string, CurriculumCourse[]> }
  >();

  curricula.forEach((curr, pIdx) => {
    const { semesterGroups } = groupedPerProgram[pIdx];
    for (const g of semesterGroups) {
      const isUnassigned = g.id === "sem-unassigned";
      const numMatch = g.id.match(/^sem-(\d+)$/);
      const order = isUnassigned ? 99 : numMatch ? Number(numMatch[1]) : 50;
      const key = isUnassigned ? "sem-unassigned" : g.id;
      const title = isUnassigned ? "Chưa gắn học kỳ / Chung" : g.title;
      const subtitle = isUnassigned
        ? "Các học phần tự chọn linh hoạt, GDTC/GDQP hoặc CTĐT gốc chưa phân kỳ"
        : `Lộ trình ${g.title.toLowerCase()} chuẩn`;

      let entry = rowMap.get(key);
      if (!entry) {
        entry = { title, subtitle, order, byCode: new Map() };
        rowMap.set(key, entry);
      }
      entry.byCode.set(curr.programCode, g.courses);
    }
  });

  return Array.from(rowMap.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([rowKey, value]) => {
      const cells = curricula.map((curr) =>
        summarizeCell(curr.programCode, value.byCode.get(curr.programCode) ?? [])
      );
      const freq = new Map<string, number>();
      cells.forEach((cell) => {
        const seen = new Set<string>();
        cell.courses.forEach((c) => {
          const k = getCourseKey(c).toUpperCase();
          if (!seen.has(k)) {
            seen.add(k);
            freq.set(k, (freq.get(k) ?? 0) + 1);
          }
        });
      });
      const sharedCourseIdsInRow = Array.from(freq.entries())
        .filter(([, count]) => count >= 2)
        .map(([k]) => k);

      return {
        rowKey,
        title: value.title,
        subtitle: value.subtitle,
        order: value.order,
        cells,
        sharedCourseIdsInRow,
      };
    });
}

export function alignCurriculaByKnowledgeGroup(
  curricula: ProgramCurriculum[]
): CompareRow[] {
  const keysOrder = (Object.keys(CANONICAL_GROUP_META) as CanonicalGroupKey[]).sort(
    (a, b) => CANONICAL_GROUP_META[a].order - CANONICAL_GROUP_META[b].order
  );

  return keysOrder
    .map((key) => {
      const meta = CANONICAL_GROUP_META[key];
      const cells = curricula.map((curr) => {
        const seen = new Set<string>();
        const filtered: CurriculumCourse[] = [];
        for (const c of curr.courses) {
          if (classifyCanonicalGroup(c, curr.schoolCode) !== key) continue;
          const ck = getCourseKey(c).toUpperCase();
          if (seen.has(ck)) continue;
          seen.add(ck);
          filtered.push(c);
        }
        filtered.sort((a, b) => {
          if (a.mandatory !== b.mandatory) return a.mandatory ? -1 : 1;
          return b.credits - a.credits;
        });
        return summarizeCell(curr.programCode, filtered);
      });

      const hasAny = cells.some((cell) => cell.courseCount > 0);
      if (!hasAny) return null;

      const freq = new Map<string, number>();
      cells.forEach((cell) => {
        cell.courses.forEach((c) => {
          const k = getCourseKey(c).toUpperCase();
          freq.set(k, (freq.get(k) ?? 0) + 1);
        });
      });
      const sharedCourseIdsInRow = Array.from(freq.entries())
        .filter(([, count]) => count >= 2)
        .map(([k]) => k);

      return {
        rowKey: key,
        title: meta.title,
        subtitle: meta.subtitle,
        order: meta.order,
        cells,
        sharedCourseIdsInRow,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
}
