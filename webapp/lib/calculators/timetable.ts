import { buildRoadmapData, type RoadmapUserData } from "@/lib/calculators/roadmap";
import type { CurriculumCourse, ProgramCurriculum } from "@/types/hust";
import type {
  AutoScheduleOptions,
  AutoScheduleResult,
  CourseClassStructure,
  CourseSelectionRequirement,
  CustomTimetableCourseInput,
  ScheduleConflict,
  TimetableClass,
  TimetableDataset,
  TimetableSession,
} from "@/types/timetable";

export const HUST_MORNING_PERIODS: Array<{
  period: number;
  start: number;
  end: number;
  label: string;
}> = [
  { period: 1, start: 6 * 60 + 45, end: 7 * 60 + 30, label: "06:45–07:30" },
  { period: 2, start: 7 * 60 + 30, end: 8 * 60 + 15, label: "07:30–08:15" },
  { period: 3, start: 8 * 60 + 25, end: 9 * 60 + 10, label: "08:25–09:10" },
  { period: 4, start: 9 * 60 + 20, end: 10 * 60 + 5, label: "09:20–10:05" },
  { period: 5, start: 10 * 60 + 15, end: 11 * 60, label: "10:15–11:00" },
  { period: 6, start: 11 * 60, end: 11 * 60 + 45, label: "11:00–11:45" },
];

export const HUST_AFTERNOON_PERIODS: Array<{
  period: number;
  start: number;
  end: number;
  label: string;
}> = [
  { period: 1, start: 12 * 60 + 30, end: 13 * 60 + 15, label: "12:30–13:15" },
  { period: 2, start: 13 * 60 + 15, end: 14 * 60, label: "13:15–14:00" },
  { period: 3, start: 14 * 60 + 10, end: 14 * 60 + 55, label: "14:10–14:55" },
  { period: 4, start: 15 * 60 + 5, end: 15 * 60 + 50, label: "15:05–15:50" },
  { period: 5, start: 16 * 60, end: 16 * 60 + 45, label: "16:00–16:45" },
  { period: 6, start: 16 * 60 + 45, end: 17 * 60 + 30, label: "16:45–17:30" },
];

export function formatMinutesToClock(minutes: number): string {
  const safe = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatMinutesCompact(minutes: number): string {
  const safe = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, "0")}${String(m).padStart(2, "0")}`;
}

export function formatDayLabel(dayOfWeek: number): string {
  if (dayOfWeek === 8) return "Chủ nhật";
  return `Thứ ${dayOfWeek}`;
}

export function formatShortDayLabel(dayOfWeek: number): string {
  if (dayOfWeek === 8) return "CN";
  return `T${dayOfWeek}`;
}

export function parseTimeRangeToMinutes(
  timeRange: string
): { startMinutes: number; endMinutes: number } | null {
  if (!timeRange) return null;
  const cleaned = timeRange.trim();
  const match = cleaned.match(/^(\d{1,2}):?(\d{2})\s*[-–—]\s*(\d{1,2}):?(\d{2})$/);
  if (!match) return null;
  const sh = Number(match[1]);
  const sm = Number(match[2]);
  const eh = Number(match[3]);
  const em = Number(match[4]);
  if (
    !Number.isInteger(sh) ||
    !Number.isInteger(sm) ||
    !Number.isInteger(eh) ||
    !Number.isInteger(em) ||
    sh > 23 ||
    eh > 24 ||
    sm > 59 ||
    em > 59
  ) {
    return null;
  }
  const startMinutes = sh * 60 + sm;
  const endMinutes = eh * 60 + em;
  if (endMinutes <= startMinutes) return null;
  return { startMinutes, endMinutes };
}

export function hustPeriodToTimeRange(
  shift: "Sáng" | "Chiều",
  startPeriod: number,
  endPeriod: number
): { timeRange: string; startMinutes: number; endMinutes: number } {
  const table = shift === "Sáng" ? HUST_MORNING_PERIODS : HUST_AFTERNOON_PERIODS;
  const s = Math.max(1, Math.min(6, Math.round(startPeriod)));
  const e = Math.max(s, Math.min(6, Math.round(endPeriod)));
  const startMinutes = table[s - 1].start;
  const endMinutes = table[e - 1].end;
  return {
    timeRange: `${formatMinutesCompact(startMinutes)}-${formatMinutesCompact(endMinutes)}`,
    startMinutes,
    endMinutes,
  };
}

export function parseWeeksString(weeksRaw: string): number[] {
  if (!weeksRaw) return [];
  const cleaned = weeksRaw.replace(/NULL/gi, "").trim().replace(/^[,;\s]+|[,;\s]+$/g, "");
  if (!cleaned) return [];

  const result = new Set<number>();
  for (const part of cleaned.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token.includes("-")) {
      const [rawA, rawB] = token.split("-", 2);
      const a = Number(rawA.trim());
      const b = Number(rawB.trim());
      if (!Number.isInteger(a) || !Number.isInteger(b) || a <= 0 || b <= 0) {
        continue;
      }
      const lo = Math.min(a, b);
      const hi = Math.min(60, Math.max(a, b));
      for (let w = lo; w <= hi; w += 1) {
        result.add(w);
      }
    } else {
      const w = Number(token);
      if (Number.isInteger(w) && w > 0 && w <= 60) {
        result.add(w);
      }
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}

export function formatWeeksCompact(weeks: number[]): string {
  if (weeks.length === 0) return "";
  const sorted = Array.from(new Set(weeks)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return ranges.join(",");
}

export function intersectWeeks(a: number[], b: number[]): number[] {
  if (a.length === 0 || b.length === 0) return [];
  const setB = new Set(b);
  const out: number[] = [];
  for (const w of a) {
    if (setB.has(w)) out.push(w);
  }
  return out;
}

export function doSessionsOverlapInTime(
  a: Pick<TimetableSession, "dayOfWeek" | "startMinutes" | "endMinutes">,
  b: Pick<TimetableSession, "dayOfWeek" | "startMinutes" | "endMinutes">
): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

export function detectScheduleConflicts(
  selectedClasses: TimetableClass[]
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < selectedClasses.length; i += 1) {
    const clsA = selectedClasses[i];
    if (!clsA.sessions || clsA.sessions.length === 0) continue;

    for (let j = i + 1; j < selectedClasses.length; j += 1) {
      const clsB = selectedClasses[j];
      if (clsA.classId === clsB.classId) continue;
      if (!clsB.sessions || clsB.sessions.length === 0) continue;

      for (const sA of clsA.sessions) {
        for (const sB of clsB.sessions) {
          if (!doSessionsOverlapInTime(sA, sB)) continue;
          const overlapWeeks = intersectWeeks(sA.weeks, sB.weeks);
          if (overlapWeeks.length === 0) continue;

          const overlapStart = Math.max(sA.startMinutes, sB.startMinutes);
          const overlapEnd = Math.min(sA.endMinutes, sB.endMinutes);
          const key = `${clsA.classId}|${clsB.classId}|${sA.dayOfWeek}|${overlapStart}|${overlapEnd}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);

          conflicts.push({
            classIdA: clsA.classId,
            courseIdA: clsA.courseId,
            courseNameA: clsA.courseNameVi,
            classTypeA: clsA.classType,
            classIdB: clsB.classId,
            courseIdB: clsB.courseId,
            courseNameB: clsB.courseNameVi,
            classTypeB: clsB.classType,
            dayOfWeek: sA.dayOfWeek,
            overlapStartMinutes: overlapStart,
            overlapEndMinutes: overlapEnd,
            overlapTimeLabel: `${formatMinutesToClock(overlapStart)}–${formatMinutesToClock(overlapEnd)}`,
            overlapWeeks,
          });
        }
      }
    }
  }

  return conflicts;
}

export function wouldClassConflict(
  candidate: TimetableClass,
  currentSelected: TimetableClass[],
  ignoreCourseId?: string
): ScheduleConflict[] {
  if (!candidate.sessions || candidate.sessions.length === 0) return [];
  const filtered = currentSelected.filter(
    (c) =>
      c.classId !== candidate.classId &&
      (!ignoreCourseId || c.courseId.toUpperCase() !== ignoreCourseId.toUpperCase())
  );
  const allConflicts = detectScheduleConflicts([candidate, ...filtered]);
  return allConflicts.filter(
    (c) => c.classIdA === candidate.classId || c.classIdB === candidate.classId
  );
}

export function analyzeCourseClassStructure(
  classesOfCourse: TimetableClass[]
): CourseClassStructure {
  const byId = new Map<string, TimetableClass>();
  for (const c of classesOfCourse) {
    byId.set(c.classId, c);
  }

  const childrenByParentId: Record<string, TimetableClass[]> = {};
  const childIds = new Set<string>();

  for (const c of classesOfCourse) {
    if (c.companionClassId && byId.has(c.companionClassId)) {
      const pid = c.companionClassId;
      if (!childrenByParentId[pid]) childrenByParentId[pid] = [];
      childrenByParentId[pid].push(c);
      childIds.add(c.classId);
    }
  }

  const ltParents: TimetableClass[] = [];
  const standaloneLectureClasses: TimetableClass[] = [];
  const labClasses: TimetableClass[] = [];
  const otherClasses: TimetableClass[] = [];
  let requiresLab = false;

  for (const c of classesOfCourse) {
    if (c.requiresLab) requiresLab = true;
    if (childIds.has(c.classId)) continue;

    const ct = c.classType.toUpperCase().trim();
    if (childrenByParentId[c.classId]?.length) {
      ltParents.push(c);
    } else if (ct === "TN") {
      labClasses.push(c);
    } else if (ct === "LT+BT" || ct === "LT") {
      standaloneLectureClasses.push(c);
    } else {
      otherClasses.push(c);
    }
  }

  return {
    ltParents,
    childrenByParentId,
    standaloneLectureClasses,
    labClasses,
    otherClasses,
    requiresLab,
  };
}

export function getRequiredComponentsStatus(
  courseId: string,
  selectedForCourse: TimetableClass[],
  allClassesForCourse: TimetableClass[]
): CourseSelectionRequirement {
  if (selectedForCourse.length === 0) {
    return {
      courseId,
      status: "empty",
      message: "Chưa chọn lớp",
      needsCompanionBt: false,
      needsLab: false,
    };
  }

  const structure = analyzeCourseClassStructure(allClassesForCourse);
  const selectedIds = new Set(selectedForCourse.map((c) => c.classId));

  // Check if selected LT parent has child BT/TH classes but none selected
  for (const sel of selectedForCourse) {
    const children = structure.childrenByParentId[sel.classId];
    if (children && children.length > 0) {
      const hasChildSelected = children.some((ch) => selectedIds.has(ch.classId));
      if (!hasChildSelected) {
        return {
          courseId,
          status: "missing_bt",
          message: `Đã chọn LT ${sel.classId} — cần chọn thêm 1 lớp BT/TH kèm`,
          missingParentId: sel.classId,
          needsCompanionBt: true,
          needsLab: false,
        };
      }
    }
  }

  // Check if selected child BT/TH is missing its parent LT
  for (const sel of selectedForCourse) {
    if (
      sel.companionClassId &&
      !selectedIds.has(sel.companionClassId) &&
      allClassesForCourse.some((c) => c.classId === sel.companionClassId)
    ) {
      return {
        courseId,
        status: "missing_lt",
        message: `Đã chọn BT ${sel.classId} — thiếu lớp LT gốc ${sel.companionClassId}`,
        missingParentId: sel.companionClassId,
        needsCompanionBt: false,
        needsLab: false,
      };
    }
  }

  // Check if any selected class requires TN lab and course offers TN classes
  const needsLab =
    selectedForCourse.some((c) => c.requiresLab) &&
    structure.labClasses.length > 0;
  const hasLabSelected = selectedForCourse.some(
    (c) => c.classType.toUpperCase().trim() === "TN"
  );
  if (needsLab && !hasLabSelected) {
    return {
      courseId,
      status: "missing_tn",
      message: "Môn yêu cầu Thí nghiệm — chưa chọn lớp TN",
      needsCompanionBt: false,
      needsLab: true,
    };
  }

  return {
    courseId,
    status: "complete",
    message: `Đã chọn đủ (${selectedForCourse.length} lớp)`,
    needsCompanionBt: false,
    needsLab: false,
  };
}

export function extractCreditsFromCreditInfo(creditInfo: string): number {
  if (!creditInfo) return 0;
  const m = creditInfo.match(/^(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

export function buildCustomTimetableClass(
  input: CustomTimetableCourseInput
): TimetableClass {
  const courseId = input.courseId.trim().toUpperCase();
  const classId = input.classId.trim() || `CUSTOM-${Date.now().toString(36).toUpperCase()}`;
  const creditInfo =
    input.creditInfo?.trim() || `${Math.max(0, input.credits)}(0-0-0-0)`;

  const sessions: TimetableSession[] = input.sessions.map((s, idx) => {
    const startMinutes = Math.max(0, Math.min(23 * 60 + 59, Math.round(s.startMinutes)));
    const endMinutes = Math.max(
      startMinutes + 15,
      Math.min(24 * 60, Math.round(s.endMinutes))
    );
    const weeks = parseWeeksString(s.weeksRaw);
    const shift =
      s.shift ||
      (startMinutes < 12 * 60 ? "Sáng" : startMinutes < 18 * 60 ? "Chiều" : "Tối");

    return {
      sessionNo: idx + 1,
      dayOfWeek: s.dayOfWeek,
      timeRange: `${formatMinutesCompact(startMinutes)}-${formatMinutesCompact(endMinutes)}`,
      startMinutes,
      endMinutes,
      shift,
      startPeriod: s.startPeriod ?? null,
      endPeriod: s.endPeriod ?? null,
      weeksRaw: s.weeksRaw.trim() || formatWeeksCompact(weeks),
      weeks: weeks.length > 0 ? weeks : [22, 25, 26, 27, 28, 29, 30, 31, 33, 34, 35, 36, 37, 38, 39, 40],
      room: (s.room ?? input.room ?? "").trim(),
    };
  });

  return {
    classId,
    companionClassId: null,
    courseId,
    courseNameVi: input.courseNameVi.trim() || courseId,
    courseNameEn: "",
    creditInfo,
    note: input.note?.trim() || "Lớp tự thêm thủ công",
    schoolAbbr: "CUSTOM",
    classType: input.classType.trim() || "LT+BT",
    requiresLab: false,
    registeredCount: null,
    maxCapacity: null,
    status: "Đăng ký",
    openBatch: "AB",
    programGroup: input.programGroup?.trim() || "TỰ NHẬP",
    teachingType: "",
    warningNote: "",
    sessions,
    isCustom: true,
  };
}

/** RFC 4180 compliant CSV parser for arbitrary client-uploaded HUST timetable CSV files. */
export function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function cleanCsvCell(val: string | undefined): string {
  if (!val) return "";
  const trimmed = val.trim();
  return trimmed.toUpperCase() === "NULL" ? "" : trimmed;
}

function parseCsvInt(val: string | undefined): number | null {
  const s = cleanCsvCell(val);
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) ? n : null;
}

function parseCsvPeriod(val: string | undefined): number | null {
  const n = parseCsvInt(val);
  return n !== null && n >= 1 && n <= 6 ? n : null;
}

function parseCsvDay(val: string | undefined): number | null {
  const s = cleanCsvCell(val).toUpperCase();
  if (!s) return null;
  if (s === "CN" || s === "CHU NHAT" || s === "CHỦ NHẬT") return 8;
  const d = Number(s);
  return Number.isInteger(d) && d >= 2 && d <= 8 ? d : null;
}

export function parseTimetableCsvText(
  csvText: string,
  fileName = "custom_tkb.csv"
): TimetableDataset {
  const rows = parseCsvRows(csvText);
  let headerIdx = -1;
  let title = "";

  for (let i = 0; i < Math.min(20, rows.length); i += 1) {
    const cells = rows[i].map((c) => c.trim()).filter(Boolean);
    if (cells.length === 0) continue;
    const set = new Set(cells);
    if (set.has("Mã_lớp") && set.has("Mã_HP")) {
      headerIdx = i;
      break;
    }
    if (!title) title = cells.join(" ");
  }

  if (headerIdx === -1) {
    throw new Error(
      "Không tìm thấy dòng tiêu đề hợp lệ (cần tối thiểu cột 'Mã_lớp' và 'Mã_HP')."
    );
  }

  const headers = rows[headerIdx].map((h) => h.trim());
  const colIndex = new Map<string, number>();
  headers.forEach((h, idx) => {
    if (h && !colIndex.has(h)) colIndex.set(h, idx);
  });

  const getCell = (row: string[], colName: string): string | undefined => {
    const idx = colIndex.get(colName);
    return idx === undefined ? undefined : row[idx];
  };

  const termMatch = title.match(/KỲ\s*(\d{5})/i);
  const termCode = termMatch?.[1] ?? "CUSTOM";
  const term =
    termCode.length === 5 ? `${termCode.slice(0, 4)}.${termCode.slice(4)}` : termCode;
  const dateMatch = title.match(/(\d{2}\.\d{2}\.\d{4})/);
  const updatedAt = dateMatch?.[1] ?? "";

  const classesMap = new Map<string, TimetableClass>();
  const sessionSeen = new Map<string, Set<string>>();
  const schools = new Set<string>();
  const programTypes = new Set<string>();
  const coursesSet = new Set<string>();
  let minWeek = Infinity;
  let maxWeek = -Infinity;
  let totalRows = 0;

  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || !row.some((c) => c.trim())) continue;
    const classId = cleanCsvCell(getCell(row, "Mã_lớp"));
    if (!classId) continue;
    totalRows += 1;

    const rawCompanion = cleanCsvCell(getCell(row, "Mã_lớp_kèm"));
    const companionClassId =
      rawCompanion && rawCompanion !== classId ? rawCompanion : null;
    const courseId = cleanCsvCell(getCell(row, "Mã_HP")).toUpperCase();
    const schoolAbbr = cleanCsvCell(getCell(row, "Trường_Viện_Khoa"));
    const programGroup = cleanCsvCell(getCell(row, "Mã_QL"));

    if (courseId) coursesSet.add(courseId);
    if (schoolAbbr) schools.add(schoolAbbr);
    if (programGroup) programTypes.add(programGroup);

    if (!classesMap.has(classId)) {
      classesMap.set(classId, {
        classId,
        companionClassId,
        courseId,
        courseNameVi: cleanCsvCell(getCell(row, "Tên_HP")),
        courseNameEn: cleanCsvCell(getCell(row, "Tên_HP_Tiếng_Anh")),
        creditInfo: cleanCsvCell(getCell(row, "Khối_lượng")),
        note: cleanCsvCell(getCell(row, "Ghi_chú")),
        schoolAbbr,
        classType: cleanCsvCell(getCell(row, "Loại_lớp")),
        requiresLab: cleanCsvCell(getCell(row, "Cần_TN")).toUpperCase() === "TN",
        registeredCount: parseCsvInt(getCell(row, "SLĐK")),
        maxCapacity: parseCsvInt(getCell(row, "SL_Max")),
        status: cleanCsvCell(getCell(row, "Trạng_thái")),
        openBatch: cleanCsvCell(getCell(row, "Đợt_mở")),
        programGroup,
        teachingType: cleanCsvCell(getCell(row, "TeachingType")),
        warningNote: cleanCsvCell(getCell(row, "Chú ý")),
        sessions: [],
      });
    }

    const dayOfWeek = parseCsvDay(getCell(row, "Thứ"));
    if (dayOfWeek === null) continue;

    const rawTime = cleanCsvCell(getCell(row, "Thời_gian"));
    const parsedTime = parseTimeRangeToMinutes(rawTime);
    const weeksRaw = cleanCsvCell(getCell(row, "Tuần")).replace(/^[,;\s]+|[,;\s]+$/g, "");
    const weeks = parseWeeksString(weeksRaw);
    for (const w of weeks) {
      if (w < minWeek) minWeek = w;
      if (w > maxWeek) maxWeek = w;
    }

    const session: TimetableSession = {
      sessionNo: parseCsvInt(getCell(row, "Buổi_số")),
      dayOfWeek,
      timeRange: parsedTime
        ? `${formatMinutesCompact(parsedTime.startMinutes)}-${formatMinutesCompact(parsedTime.endMinutes)}`
        : rawTime,
      startMinutes: parsedTime?.startMinutes ?? 0,
      endMinutes: parsedTime?.endMinutes ?? 0,
      shift: cleanCsvCell(getCell(row, "Kíp")),
      startPeriod: parseCsvPeriod(getCell(row, "BĐ")),
      endPeriod: parseCsvPeriod(getCell(row, "KT")),
      weeksRaw,
      weeks,
      room: cleanCsvCell(getCell(row, "Phòng")),
    };

    let seen = sessionSeen.get(classId);
    if (!seen) {
      seen = new Set<string>();
      sessionSeen.set(classId, seen);
    }
    const dedupKey = `${session.sessionNo ?? ""}|${session.dayOfWeek}|${session.timeRange}|${session.weeksRaw}|${session.room}`;
    if (!seen.has(dedupKey)) {
      seen.add(dedupKey);
      classesMap.get(classId)!.sessions.push(session);
    }
  }

  const classes = Array.from(classesMap.values());
  for (const cls of classes) {
    cls.sessions.sort((a, b) => {
      const sa = a.sessionNo ?? 9999;
      const sb = b.sessionNo ?? 9999;
      if (sa !== sb) return sa - sb;
      if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
      return a.startMinutes - b.startMinutes;
    });
  }
  classes.sort((a, b) => {
    const cmp = a.courseId.localeCompare(b.courseId);
    return cmp !== 0 ? cmp : a.classId.localeCompare(b.classId);
  });

  return {
    meta: {
      term,
      termCode,
      title: title || `TKB tải lên: ${fileName}`,
      updatedAt,
      totalRows,
      totalClasses: classes.length,
      totalCourses: coursesSet.size,
      weekRange: minWeek <= maxWeek ? [minWeek, maxWeek] : [],
      schools: Array.from(schools).sort(),
      programTypes: Array.from(programTypes).sort(),
    },
    classes,
  };
}

export function extractCoursesFromRoadmapStorage(
  curriculum: ProgramCurriculum,
  roadmapUserData: RoadmapUserData | null,
  targetSemester: string | "learning_now"
): { courses: CurriculumCourse[]; source: "local_roadmap" | "default_curriculum" } {
  const { nodes } = buildRoadmapData(curriculum);
  const courseByKey = new Map<string, CurriculumCourse>();
  for (const c of curriculum.courses) {
    const key = c.courseId?.trim() || `TITLE:${(c.nameVi || "Khác").trim()}`;
    if (!courseByKey.has(key)) courseByKey.set(key, c);
  }

  const hasLocalData = Boolean(
    roadmapUserData && Object.keys(roadmapUserData).length > 0
  );

  const matched: CurriculumCourse[] = [];
  for (const node of nodes) {
    const entry = roadmapUserData?.[node.id];
    const effectiveSemester = entry?.semester || node.defaultSemester;
    const isIgnored = entry?.status === 3;
    if (isIgnored) continue;

    if (targetSemester === "learning_now") {
      if (entry?.status === 1) {
        const course = courseByKey.get(node.id);
        if (course) matched.push(course);
      }
    } else if (effectiveSemester === targetSemester) {
      const course = courseByKey.get(node.id);
      if (course) matched.push(course);
    }
  }

  return {
    courses: matched,
    source: hasLocalData ? "local_roadmap" : "default_curriculum",
  };
}

export function parseBulkCourseCodes(rawInput: string): string[] {
  if (!rawInput) return [];
  const matches = rawInput.toUpperCase().match(/\b[A-Z]{2,5}\d{3,4}[A-Z0-9]{0,2}\b/g);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    if (!seen.has(m)) {
      seen.add(m);
      out.push(m);
    }
  }
  return out;
}

export function suggestProgramGroupForTier(tier: string): string {
  switch (tier) {
    case "standard":
      return "CT CHUẨN";
    case "elitech":
    case "elitech_premium":
    case "talent":
    case "pfiev":
      return "ELITECH";
    case "dual_degree":
    case "international":
      return "ALL";
    default:
      return "ALL";
  }
}

function isClassOpenAndHasSeat(cls: TimetableClass): boolean {
  const st = cls.status.trim().toLowerCase();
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
  return true;
}

function buildValidBundlesForCourse(
  allClasses: TimetableClass[],
  options: AutoScheduleOptions,
  pinnedSet: Set<string>
): TimetableClass[][] {
  const pinnedForCourse = allClasses.filter((c) => pinnedSet.has(c.classId));
  const progFilter =
    options.programFilter && options.programFilter !== "ALL"
      ? options.programFilter.toUpperCase()
      : "";

  const isAllowed = (c: TimetableClass): boolean => {
    if (pinnedSet.has(c.classId)) return true;
    if (progFilter && c.programGroup.toUpperCase() !== progFilter) return false;
    if (options.excludeFullOrClosed && !isClassOpenAndHasSeat(c)) return false;
    return true;
  };

  // Filter classes while keeping pinned classes and parents/children needed by pinned
  const eligible = allClasses.filter(isAllowed);
  const pool = eligible.length > 0 ? eligible : allClasses.filter((c) => !options.excludeFullOrClosed || isClassOpenAndHasSeat(c));
  if (pool.length === 0) return [];

  const structure = analyzeCourseClassStructure(pool);
  const bundles: TimetableClass[][] = [];

  const pickLabs = (requiresLab: boolean): TimetableClass[][] => {
    if (!requiresLab || structure.labClasses.length === 0) return [[]];
    const pinnedLab = structure.labClasses.filter((l) => pinnedSet.has(l.classId));
    const candidates = pinnedLab.length > 0 ? pinnedLab : structure.labClasses;
    return candidates.slice(0, 12).map((l) => [l]);
  };

  // Standalone LT+BT or LT without children
  for (const cls of structure.standaloneLectureClasses) {
    if (
      pinnedForCourse.length > 0 &&
      pinnedForCourse.some((p) => p.classType.toUpperCase() !== "TN" && p.classId !== cls.classId)
    ) {
      continue;
    }
    for (const lab of pickLabs(cls.requiresLab)) {
      bundles.push([cls, ...lab]);
    }
  }

  // LT parent + child BT/TH
  for (const parent of structure.ltParents) {
    const children = structure.childrenByParentId[parent.classId] ?? [];
    if (children.length === 0) {
      for (const lab of pickLabs(parent.requiresLab)) {
        bundles.push([parent, ...lab]);
      }
      continue;
    }
    for (const child of children) {
      if (
        pinnedForCourse.length > 0 &&
        !pinnedForCourse.every(
          (p) =>
            p.classId === parent.classId ||
            p.classId === child.classId ||
            p.classType.toUpperCase() === "TN"
        )
      ) {
        continue;
      }
      for (const lab of pickLabs(parent.requiresLab || child.requiresLab)) {
        bundles.push([parent, child, ...lab]);
      }
    }
  }

  // Other classes (ĐA, TT, ĐATN, etc.) if no LT/LT+BT bundles were built
  if (bundles.length === 0) {
    const fallback = pinnedForCourse.length > 0 ? [pinnedForCourse] : pool.slice(0, 15).map((c) => [c]);
    return fallback;
  }

  // Strictly enforce that any pinned class of this course is included
  const filtered =
    pinnedForCourse.length > 0
      ? bundles.filter((b) => {
          const ids = new Set(b.map((c) => c.classId));
          return pinnedForCourse.every((p) => ids.has(p.classId));
        })
      : bundles;

  // Deduplicate identical time signatures to keep search space fast and diverse
  const uniqueBySig = new Map<string, TimetableClass[]>();
  for (const b of filtered.length > 0 ? filtered : [pinnedForCourse]) {
    const sig = b
      .flatMap((c) =>
        c.sessions.length > 0
          ? c.sessions.map((s) => `${s.dayOfWeek}:${s.startMinutes}-${s.endMinutes}:${s.weeksRaw}`)
          : [`NOSCHED:${c.classType}`]
      )
      .sort()
      .join("|");
    if (!uniqueBySig.has(sig)) {
      uniqueBySig.set(sig, b);
    }
  }

  return Array.from(uniqueBySig.values()).slice(0, 24);
}

function scoreSchedule(
  classes: TimetableClass[],
  options: AutoScheduleOptions
): AutoScheduleResult {
  const daysSet = new Set<number>();
  let morningSessions = 0;
  let afternoonSessions = 0;
  const sessionsByDay = new Map<number, Array<{ s: number; e: number }>>();

  for (const cls of classes) {
    for (const ses of cls.sessions) {
      daysSet.add(ses.dayOfWeek);
      if (ses.startMinutes < 12 * 60) morningSessions += 1;
      else afternoonSessions += 1;
      let list = sessionsByDay.get(ses.dayOfWeek);
      if (!list) {
        list = [];
        sessionsByDay.set(ses.dayOfWeek, list);
      }
      list.push({ s: ses.startMinutes, e: ses.endMinutes });
    }
  }

  let totalGapMinutes = 0;
  for (const slots of sessionsByDay.values()) {
    slots.sort((a, b) => a.s - b.s);
    for (let i = 1; i < slots.length; i += 1) {
      const gap = slots[i].s - slots[i - 1].e;
      if (gap > 0) totalGapMinutes += gap;
    }
  }

  const activeDays = Array.from(daysSet).sort((a, b) => a - b);
  let score = 1000;
  if (options.preferFreeDays !== false) {
    score -= activeDays.length * 45;
  }
  if (options.preferCompactSlots !== false) {
    score -= Math.round(totalGapMinutes / 15) * 2;
  }
  if (options.preferMorning) {
    score += morningSessions * 12 - afternoonSessions * 8;
  }
  if (options.preferAfternoon) {
    score += afternoonSessions * 12 - morningSessions * 8;
  }

  // Slight bonus for classes that still have open seats
  for (const cls of classes) {
    if (isClassOpenAndHasSeat(cls)) score += 3;
  }

  return {
    classes,
    classIds: classes.map((c) => c.classId),
    score,
    activeDays,
    morningSessions,
    afternoonSessions,
    totalGapMinutes,
    conflictCount: 0,
  };
}

export function generateAutoSchedules(
  options: AutoScheduleOptions
): AutoScheduleResult[] {
  const maxResults = options.maxResults ?? 5;
  const maxNodesVisited = options.maxNodesVisited ?? 20000;
  const pinnedSet = new Set(options.pinnedClassIds ?? []);

  const courseBundles = options.courseIds
    .map((cid) => {
      const list = options.classesByCourse[cid] ?? [];
      return {
        courseId: cid,
        bundles: buildValidBundlesForCourse(list, options, pinnedSet),
      };
    })
    .filter((entry) => entry.bundles.length > 0);

  if (courseBundles.length === 0) return [];

  // Most constrained first heuristic for fast pruning
  courseBundles.sort((a, b) => a.bundles.length - b.bundles.length);

  const results: AutoScheduleResult[] = [];
  const chosen: TimetableClass[] = [];
  let visited = 0;

  function backtrack(idx: number) {
    if (visited >= maxNodesVisited) return;
    visited += 1;

    if (idx === courseBundles.length) {
      results.push(scoreSchedule([...chosen], options));
      if (results.length > 60) {
        results.sort((a, b) => b.score - a.score);
        results.length = 40;
      }
      return;
    }

    const { bundles } = courseBundles[idx];
    for (const bundle of bundles) {
      if (visited >= maxNodesVisited) break;

      // Check internal & existing conflicts
      let hasConflict = false;
      for (const candidate of bundle) {
        if (wouldClassConflict(candidate, chosen).length > 0) {
          hasConflict = true;
          break;
        }
      }
      if (hasConflict) continue;

      for (const c of bundle) chosen.push(c);
      backtrack(idx + 1);
      chosen.length -= bundle.length;
    }
  }

  backtrack(0);

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, maxResults);
}

function formatIcsDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}${ss}`;
}

/** Exports selected timetable classes as an RFC 5545 .ics calendar file. */
export function exportTimetableToIcs(
  selectedClasses: TimetableClass[],
  semesterStartMondayIso = "2027-02-15",
  baseWeekNumber = 25
): string {
  const baseDate = new Date(`${semesterStartMondayIso}T00:00:00Z`);
  const validBase = !Number.isNaN(baseDate.getTime());
  const startMonday = validBase ? baseDate : new Date("2027-02-15T00:00:00Z");

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HUST Helper//Timetable Planner//VI",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:Thời khóa biểu HUST",
    "X-WR-TIMEZONE:Asia/Ho_Chi_Minh",
  ];

  for (const cls of selectedClasses) {
    for (const s of cls.sessions) {
      const dayOffset = s.dayOfWeek - 2; // Monday (2) = +0
      for (const week of s.weeks) {
        const weekOffsetDays = (week - baseWeekNumber) * 7 + dayOffset;
        const evStart = new Date(startMonday.getTime());
        evStart.setUTCDate(evStart.getUTCDate() + weekOffsetDays);
        evStart.setUTCHours(
          Math.floor(s.startMinutes / 60),
          s.startMinutes % 60,
          0,
          0
        );

        const evEnd = new Date(startMonday.getTime());
        evEnd.setUTCDate(evEnd.getUTCDate() + weekOffsetDays);
        evEnd.setUTCHours(
          Math.floor(s.endMinutes / 60),
          s.endMinutes % 60,
          0,
          0
        );

        const uid = `${cls.classId}-${s.dayOfWeek}-w${week}-${s.startMinutes}@hust-helper`;
        const summary = `${cls.courseId} - ${cls.courseNameVi} (${cls.classType})`;
        const desc = `Mã lớp: ${cls.classId}\\nTuần học: ${s.weeksRaw}${cls.note ? `\\nGhi chú: ${cls.note}` : ""}`;

        lines.push(
          "BEGIN:VEVENT",
          `UID:${uid}`,
          `DTSTART;TZID=Asia/Ho_Chi_Minh:${formatIcsDate(evStart)}`,
          `DTEND;TZID=Asia/Ho_Chi_Minh:${formatIcsDate(evEnd)}`,
          `SUMMARY:${summary.replace(/[,;]/g, " ")}`,
          `LOCATION:${(s.room || "").replace(/[,;]/g, " ")}`,
          `DESCRIPTION:${desc.replace(/[,;]/g, " ")}`,
          "END:VEVENT"
        );
      }
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}


export type TimetableShiftFilter = "ALL" | "Sáng" | "Chiều";
export type TimetableComponentMode = "auto" | "all" | "lecture" | "bt" | "lab";

export interface CourseAvailableClassesResult {
  /** Candidate classes eligible to overlay on the weekly grid (excluding already-selected classes). */
  candidateClasses: TimetableClass[];
  /** All filtered classes (including selected classes) for compact list fallback. */
  allMatchingClasses: TimetableClass[];
  /** Classes matching filters that have no fixed time sessions (ĐA, TT, ĐATN...). */
  unscheduledCandidates: TimetableClass[];
  /** Guided component phase based on HUST LT -> BT -> TN structure. */
  activeComponentPhase: "lecture" | "bt_for_parent" | "lab" | "all";
  activeParentId: string | null;
  phaseHint: string;
  stats: {
    totalRaw: number;
    hiddenByProgram: number;
    hiddenByFullOrClosed: number;
    hiddenByConflict: number;
    hiddenByShift: number;
  };
}

export interface CandidateTimeSlot {
  key: string;
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  classes: TimetableClass[];
  sessions: TimetableSession[];
}

/**
 * Filter available classes for a focused course in Step 3 (on-calendar selection),
 * respecting HUST LT -> companion BT -> TN lab pairing, program group, capacity,
 * shift preference, and week-aware conflict exclusion.
 */
export function filterAvailableClassesForCourse(
  courseId: string,
  allClassesOfCourse: TimetableClass[],
  selectedClasses: TimetableClass[],
  options: {
    programGroupFilter: string;
    hideFullOrClosed: boolean;
    hideConflicts: boolean;
    shiftFilter?: TimetableShiftFilter;
    componentMode?: TimetableComponentMode;
  }
): CourseAvailableClassesResult {
  const normCid = courseId.trim().toUpperCase();
  const shiftFilter = options.shiftFilter ?? "ALL";
  const componentMode = options.componentMode ?? "auto";
  const selectedForCourse = selectedClasses.filter(
    (c) => c.courseId.toUpperCase() === normCid
  );
  const selectedIdSet = new Set(selectedForCourse.map((c) => c.classId));
  const reqStatus = getRequiredComponentsStatus(
    normCid,
    selectedForCourse,
    allClassesOfCourse
  );
  const fullStructure = analyzeCourseClassStructure(allClassesOfCourse);

  // Determine which component layer should be surfaced on the calendar grid
  let activeComponentPhase: "lecture" | "bt_for_parent" | "lab" | "all" = "all";
  let activeParentId: string | null = null;
  let phaseHint = "Bấm trực tiếp vào khung giờ lớp khả dụng trên lịch để chọn.";

  if (componentMode === "lecture") {
    activeComponentPhase = "lecture";
    phaseHint = "Đang hiện các lớp Lý thuyết (LT / LT+BT).";
  } else if (componentMode === "bt") {
    activeComponentPhase = "bt_for_parent";
    activeParentId =
      reqStatus.missingParentId ??
      selectedForCourse.find((c) => (fullStructure.childrenByParentId[c.classId]?.length ?? 0) > 0)
        ?.classId ??
      null;
    phaseHint = activeParentId
      ? `Đang hiện các lớp BT/TH kèm cho lớp LT #${activeParentId}.`
      : "Đang hiện các lớp Bài tập / Thực hành kèm.";
  } else if (componentMode === "lab") {
    activeComponentPhase = "lab";
    phaseHint = "Đang hiện các lớp Thí nghiệm (TN).";
  } else if (componentMode === "all") {
    activeComponentPhase = "all";
    phaseHint = "Đang hiện tất cả loại lớp khả dụng trên lịch.";
  } else {
    // Smart "auto" guidance for HUST LT -> companion BT -> TN flow
    if (reqStatus.status === "missing_bt" && reqStatus.missingParentId) {
      activeComponentPhase = "bt_for_parent";
      activeParentId = reqStatus.missingParentId;
      phaseHint = `Đã chọn LT #${activeParentId} — chọn thêm 1 lớp BT/TH kèm ngay trên lịch!`;
    } else if (reqStatus.status === "missing_tn") {
      activeComponentPhase = "lab";
      phaseHint = "Môn yêu cầu Thí nghiệm — chọn thêm 1 lớp TN ngay trên lịch!";
    } else if (
      reqStatus.status === "empty" &&
      (fullStructure.ltParents.length > 0 || fullStructure.labClasses.length > 0) &&
      (fullStructure.ltParents.length > 0 || fullStructure.standaloneLectureClasses.length > 0)
    ) {
      activeComponentPhase = "lecture";
      phaseHint =
        fullStructure.ltParents.length > 0
          ? "Bước 1: Chọn 1 lớp Lý thuyết (LT / LT+BT) trên lịch — sau đó web sẽ hiện lớp BT kèm."
          : "Chọn 1 lớp học chính trên lịch (sau đó chọn lớp TN nếu môn yêu cầu).";
    } else if (reqStatus.status === "complete") {
      activeComponentPhase = "all";
      phaseHint =
        "Môn này đã chọn đủ lớp — bạn vẫn có thể bấm vào khung giờ khác trên lịch để đổi lớp.";
    }
  }

  let hiddenByProgram = 0;
  let hiddenByFullOrClosed = 0;
  let hiddenByConflict = 0;
  let hiddenByShift = 0;

  const allMatchingClasses: TimetableClass[] = [];
  const candidateClasses: TimetableClass[] = [];
  const unscheduledCandidates: TimetableClass[] = [];

  for (const cls of allClassesOfCourse) {
    const isSelected = selectedIdSet.has(cls.classId);
    const ct = cls.classType.toUpperCase().trim();

    if (!isSelected && !cls.isCustom) {
      if (
        options.programGroupFilter !== "ALL" &&
        cls.programGroup.toUpperCase() !== options.programGroupFilter.toUpperCase()
      ) {
        hiddenByProgram += 1;
        continue;
      }

      if (options.hideFullOrClosed && !isClassOpenAndHasSeat(cls)) {
        hiddenByFullOrClosed += 1;
        continue;
      }

      if (shiftFilter !== "ALL" && cls.sessions.length > 0) {
        const matchesShift = cls.sessions.every((s) =>
          shiftFilter === "Sáng"
            ? s.startMinutes < 12 * 60
            : s.startMinutes >= 12 * 60
        );
        if (!matchesShift) {
          hiddenByShift += 1;
          continue;
        }
      }

      // Conflict check: when checking a TN or BT child, don't ignore the parent LT of the same course!
      const isCompanionOrLab = Boolean(cls.companionClassId) || ct === "TN";
      if (options.hideConflicts) {
        const conf = wouldClassConflict(
          cls,
          selectedClasses,
          isCompanionOrLab ? undefined : normCid
        );
        if (conf.length > 0) {
          hiddenByConflict += 1;
          continue;
        }
      }
    }

    allMatchingClasses.push(cls);

    if (isSelected) continue;

    // Component-phase filtering for clean calendar overlay
    let includeInOverlay = true;
    if (activeComponentPhase === "lecture") {
      const isChildBt =
        Boolean(cls.companionClassId) &&
        allClassesOfCourse.some((p) => p.classId === cls.companionClassId);
      includeInOverlay = !isChildBt && ct !== "TN";
    } else if (activeComponentPhase === "bt_for_parent") {
      includeInOverlay = activeParentId
        ? cls.companionClassId === activeParentId
        : Boolean(cls.companionClassId);
    } else if (activeComponentPhase === "lab") {
      includeInOverlay = ct === "TN";
    }

    if (!includeInOverlay) continue;

    if (cls.sessions.length === 0) {
      unscheduledCandidates.push(cls);
    } else {
      candidateClasses.push(cls);
    }
  }

  return {
    candidateClasses,
    allMatchingClasses,
    unscheduledCandidates,
    activeComponentPhase,
    activeParentId,
    phaseHint,
    stats: {
      totalRaw: allClassesOfCourse.length,
      hiddenByProgram,
      hiddenByFullOrClosed,
      hiddenByConflict,
      hiddenByShift,
    },
  };
}

/**
 * Group candidate classes sharing the exact same (dayOfWeek, startMinutes, endMinutes)
 * into clean CandidateTimeSlots so the WeeklyGrid never collapses into tiny unreadably narrow lanes
 * when a popular course (e.g. MI1111, SSH1111) has 8+ parallel rooms in the same period.
 */
export function groupCandidateClassesBySlot(
  candidateClasses: TimetableClass[],
  selectedWeek: number | "all" = "all"
): CandidateTimeSlot[] {
  const slotMap = new Map<string, CandidateTimeSlot>();

  for (const cls of candidateClasses) {
    for (const s of cls.sessions) {
      if (selectedWeek !== "all" && !s.weeks.includes(selectedWeek)) continue;
      const key = `${s.dayOfWeek}|${s.startMinutes}|${s.endMinutes}`;
      const existing = slotMap.get(key);
      if (existing) {
        if (!existing.classes.some((c) => c.classId === cls.classId)) {
          existing.classes.push(cls);
          existing.sessions.push(s);
        }
      } else {
        slotMap.set(key, {
          key,
          dayOfWeek: s.dayOfWeek,
          startMinutes: s.startMinutes,
          endMinutes: s.endMinutes,
          classes: [cls],
          sessions: [s],
        });
      }
    }
  }

  return Array.from(slotMap.values()).sort((a, b) => {
    if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    return a.endMinutes - b.endMinutes;
  });
}
