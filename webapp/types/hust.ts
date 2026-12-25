export type SchoolCode =
  | "soict"
  | "seee"
  | "sme"
  | "scls"
  | "sem"
  | "smse"
  | "fami"
  | "sep"
  | "fed"
  | "sofl";

export type ProgramTier =
  | "standard"
  | "elitech"
  | "elitech_premium"
  | "talent"
  | "pfiev"
  | "dual_degree"
  | "international";

export type BillingMode = "tchp" | "semester_flat";

export type CompletenessLevel =
  | "full_semester_plan"
  | "full_course_list"
  | "blocks_and_core_courses";

export interface TuitionBreakdownRow {
  label: string;
  credits: number;
  tchp: number;
  unitPriceVnd: number;
  amountVnd: number;
}

export interface PerSemesterTuitionEstimate {
  semester: number;
  credits: number;
  tchp: number;
  tuitionVnd: number;
}

export interface ComputedTuition {
  method: string;
  totalRequiredCredits: number;
  estimatedRequiredTchp: number;
  totalDegreeTuitionVnd: number;
  avgYearVnd: number;
  avgSemesterVnd: number;
  breakdownRows: TuitionBreakdownRow[];
  formulaText: string;
  perSemesterEstimates: PerSemesterTuitionEstimate[];
}

export interface ProgramTuition {
  billingMode: BillingMode;
  unitPricePerTchp2026Vnd: number;
  generalEdUnitPricePerTchp2026Vnd: number;
  partnerFeePerYearVnd: number;
  yearlyMinVnd: number;
  yearlyMaxVnd: number;
  semesterMinVnd: number;
  semesterMaxVnd: number;
  decisionRefs: string[];
  computed: ComputedTuition;
}

export interface StemEligibility {
  eligible: boolean;
  hustStemCode: string | null;
  group: string | null;
  stipendMonthlyVnd: number;
  annualStipendVnd: number;
}

export interface ProgramSummary {
  programCode: string;
  aliases: string[];
  moetMajorCode: string;
  nameVi: string;
  nameEn: string;
  schoolCode: SchoolCode;
  schoolName: string;
  programTier: ProgramTier;
  language: string;
  durationYears: number;
  totalCredits: number;
  estimatedAvgTchpPerYear: number;
  tuition: ProgramTuition;
  stemEligibility: StemEligibility;
  hasKkhtHistory: boolean;
  curriculumFile: string;
  curriculumCourseCount: number;
  curriculumCompleteness: CompletenessLevel;
  sourceUrls: string[];
}

export interface ProgramsMasterData {
  generatedAt: string;
  totalPrograms: number;
  bySchoolCounts: Record<SchoolCode, number>;
  byTierCounts: Record<ProgramTier, number>;
  programs: ProgramSummary[];
}

export interface CurriculumCourse {
  courseId: string | null;
  nameVi: string;
  nameEn: string;
  credits: number;
  creditInfo: string;
  tchp: number;
  unitPriceVnd: number;
  rateCategory?: string;
  estimatedTuitionVnd: number;
  tchpRule: string;
  examWeight: number | null;
  semester: number | null;
  block: string;
  subBlock?: string;
  mandatory: boolean;
  requiredBlockCredits?: number | null;
  outlineUrl: string;
  matchedBy: string;
}

export interface KnowledgeBlockSummary {
  title: string;
  requiredCredits: number | null;
  mandatoryCredits: number;
  electiveCredits: number;
  totalListedCredits: number;
  totalListedTchp: number;
  estimatedBlockTuitionVnd: number;
  courseCount: number;
}

export interface ProgramCurriculum {
  programCode: string;
  nameVi: string;
  nameEn: string;
  schoolCode: SchoolCode;
  schoolName: string;
  programTier: ProgramTier;
  language: string;
  durationYears: number;
  totalCredits: number;
  curriculumCompleteness: CompletenessLevel;
  overviewText: string;
  curriculumSummaryText: string;
  tuition: ProgramTuition;
  stemEligibility: StemEligibility;
  courseCount: number;
  listedCoursesTotalCredits: number;
  listedCoursesTotalTchp: number;
  knowledgeBlocks?: KnowledgeBlockSummary[];
  courses: CurriculumCourse[];
  coursesBySemester: Record<string, CurriculumCourse[]>;
  sourceUrls: string[];
}

export interface TuitionDecision {
  number: string;
  academicYear: string;
  date: string;
  signer: string;
  summary: string;
  sourceUrl: string;
  ctsvUrl?: string;
}

export interface TchpFormula {
  description: string;
  theoryWeightPer15Periods: number;
  exerciseWeightPer15Periods: number;
  labPracticeWeightPer15Periods: number;
  specialCourseMultipliers: Record<string, number>;
  retakeAndSmallClassRules: {
    under20StudentsMultiplier: number;
    under10StudentsMultiplier: number;
    standardRetakeMultiplier: number;
    summerTermMultiplier: number;
    selfFundedForeignStudentMultiplier: number;
    note: string;
  };
}

export interface TuitionScheduleData {
  generatedAt: string;
  decisions: TuitionDecision[];
  tchpFormula: TchpFormula;
  tierBracketsVnd: Record<string, unknown>;
  generalEdUnitPriceNonStandard2026Vnd: number;
}

export interface CourseBook {
  title: string;
  authors?: string;
  year?: string;
  publisher?: string;
}

export interface CourseDetail {
  courseId: string;
  nameVi: string;
  nameEn: string;
  credits: number | null;
  creditInfo: string;
  ects: number | null;
  examWeight: number | null;
  unitName: string;
  resumeVi: string;
  resumeEn: string;
  descriptionVi: string;
  descriptionEn: string;
  syllabusUrls: string[];
  outlineUrls: string[];
  textBooks: CourseBook[];
  refBooks: CourseBook[];
  lastSemesters: string[];
}

export * from "./timetable";
export * from "./scholarship";
