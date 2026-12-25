export interface TimetableSession {
  sessionNo: number | null;
  dayOfWeek: number; // 2 (Thứ 2) .. 8 (Chủ nhật)
  timeRange: string; // e.g. "0645-0910"
  startMinutes: number; // minutes from midnight, e.g. 405
  endMinutes: number; // minutes from midnight, e.g. 550
  shift: string; // "Sáng" | "Chiều" | "Tối" | ""
  startPeriod: number | null; // 1..6 if standard period
  endPeriod: number | null; // 1..6 if standard period
  weeksRaw: string; // e.g. "22,25-31,33-40"
  weeks: number[]; // expanded sorted unique week numbers
  room: string; // "" if unscheduled / NULL
}

export interface TimetableClass {
  classId: string;
  companionClassId: string | null; // Points to parent LT classId for BT/TH children
  courseId: string;
  courseNameVi: string;
  courseNameEn: string;
  creditInfo: string; // e.g. "3(3-1-0-6)"
  note: string;
  schoolAbbr: string;
  classType: string; // "LT+BT" | "LT" | "BT" | "TN" | "TH" | "ĐA" | "TT" | "ĐATN" | ...
  requiresLab: boolean;
  registeredCount: number | null;
  maxCapacity: number | null;
  status: string; // "Đăng ký" | "Kết thúc ĐK" | "Đang xếp TKB" | "Huỷ lớp"
  openBatch: string;
  programGroup: string; // "CT CHUẨN" | "ELITECH" | "SIE" | "KSCSDT"
  teachingType: string; // "" | "Blend" | "OMO" | "Hybrid"
  warningNote: string;
  sessions: TimetableSession[];
  isCustom?: boolean;
}

export interface TimetableMeta {
  term: string;
  termCode: string;
  title: string;
  updatedAt: string;
  totalRows: number;
  totalClasses: number;
  totalCourses: number;
  weekRange: [number, number] | [];
  schools: string[];
  programTypes: string[];
}

export interface TimetableDataset {
  meta: TimetableMeta;
  classes: TimetableClass[];
}

export interface TimetableAvailableTerm {
  term: string;
  termCode: string;
  file: string;
  updatedAt: string;
  totalClasses: number;
  totalCourses: number;
}

export interface TimetableCourseSummary {
  courseId: string;
  nameVi: string;
  nameEn: string;
  creditInfo: string;
  classCount: number;
  programGroups: string[];
  classTypes: string[];
  openCount: number;
}

export interface TimetableIndexData {
  meta: TimetableMeta;
  availableTerms: TimetableAvailableTerm[];
  courses: TimetableCourseSummary[];
}

export interface MinimalCatalogCourse {
  courseId: string;
  nameVi: string;
  nameEn: string;
  credits: number;
  creditInfo: string;
  tchpStandard: number;
}

export interface ScheduleConflict {
  classIdA: string;
  courseIdA: string;
  courseNameA: string;
  classTypeA: string;
  classIdB: string;
  courseIdB: string;
  courseNameB: string;
  classTypeB: string;
  dayOfWeek: number;
  overlapStartMinutes: number;
  overlapEndMinutes: number;
  overlapTimeLabel: string; // e.g. "09:20-11:00"
  overlapWeeks: number[];
}

export interface CourseClassStructure {
  ltParents: TimetableClass[];
  childrenByParentId: Record<string, TimetableClass[]>;
  standaloneLectureClasses: TimetableClass[]; // LT+BT, or LT with no children
  labClasses: TimetableClass[]; // TN
  otherClasses: TimetableClass[]; // ĐA, TT, ĐATN, orphan BT/TH, custom...
  requiresLab: boolean;
}

export interface CourseSelectionRequirement {
  courseId: string;
  status: "empty" | "complete" | "missing_bt" | "missing_lt" | "missing_tn" | "multiple_warnings";
  message: string;
  missingParentId?: string;
  needsCompanionBt: boolean;
  needsLab: boolean;
}

export interface CustomTimetableCourseInput {
  courseId: string;
  courseNameVi: string;
  credits: number;
  creditInfo?: string;
  classId: string;
  classType: string;
  programGroup?: string;
  room: string;
  note?: string;
  sessions: Array<{
    dayOfWeek: number;
    startMinutes: number;
    endMinutes: number;
    weeksRaw: string;
    room?: string;
    shift?: string;
    startPeriod?: number | null;
    endPeriod?: number | null;
  }>;
}

export interface AutoScheduleOptions {
  courseIds: string[];
  classesByCourse: Record<string, TimetableClass[]>;
  pinnedClassIds?: string[];
  programFilter?: string; // "" or "ALL" means all
  excludeFullOrClosed?: boolean;
  preferFreeDays?: boolean;
  preferCompactSlots?: boolean;
  preferMorning?: boolean;
  preferAfternoon?: boolean;
  maxResults?: number;
  maxNodesVisited?: number;
}

export interface AutoScheduleResult {
  classes: TimetableClass[];
  classIds: string[];
  score: number;
  activeDays: number[];
  morningSessions: number;
  afternoonSessions: number;
  totalGapMinutes: number;
  conflictCount: number;
}

export interface TimetableCourseEntry {
  courseId: string;
  nameVi: string;
  nameEn?: string;
  credits?: number;
  creditInfo?: string;
  tchp?: number;
  colorIndex: number;
  isCustom?: boolean;
  source?: "manual" | "roadmap" | "search";
}

export interface SavedTimetablePlan {
  id: string;
  name: string;
  termCode: string;
  linkedProgramCode: string | null;
  linkedSemester: string | null;
  courses: TimetableCourseEntry[];
  selectedClassIds: string[];
  pinnedClassIds: string[];
  customClasses: TimetableClass[];
  updatedAt: string;
}
