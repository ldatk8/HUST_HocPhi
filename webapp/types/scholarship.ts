import type { ProgramTier, SchoolCode } from "./hust";

export type ScholarshipTier = "A" | "B" | "C";

export type KkhtDataKind = "recipient_stats" | "official_cutoff_table";

export interface KkhtTierStats {
  count: number;
  minGpa: number;
  p25Gpa: number;
  medianGpa: number;
  avgGpa: number;
  p75Gpa: number;
  maxGpa: number;
  minDrl: number;
  medianDrl: number;
  avgDrl: number;
  maxDrl: number;
  minAmountVnd?: number;
  medianAmountVnd?: number;
  avgAmountVnd?: number;
  maxAmountVnd?: number;
}

export interface KkhtRuleTier {
  tier: ScholarshipTier;
  label: string;
  minGpa: number;
  minDrl: number;
  tuitionMultiplier: number;
}

export interface KkhtRules {
  tiers: KkhtRuleTier[];
  generalConditions: string[];
  legalBasis?: string;
  scholarshipFundRatioOfTuition?: number;
  fundAllocation?: string;
  selectionOrder?: string;
  baseAmountFormula?: string;
  minCreditsNote?: string;
}

export interface KkhtTermSummary {
  term: string;
  label: string;
  dataKind: KkhtDataKind;
  sourceFile: string;
  totalAwards?: number;
  totalCutoffRows?: number;
  tierCounts: Record<ScholarshipTier, number>;
  cohorts: string[];
  bySchoolCounts?: Partial<Record<SchoolCode, number>>;
}

export interface KkhtUnavailableTerm {
  term: string;
  reportedTotal: number | null;
  reason: string;
}

export interface KkhtOverviewData {
  generatedAt: string;
  privacyNotice: string;
  kkhtRules: KkhtRules;
  terms: KkhtTermSummary[];
  unavailableTerms: KkhtUnavailableTerm[];
}

export interface KkhtCutoff2020Row {
  term: string;
  cohort: string;
  schoolCode: SchoolCode;
  programCode: string;
  majorGroupCode: string;
  majorDisplayName: string;
  tier: ScholarshipTier;
  minGpaRule: number;
  minDrlRule: number;
  cutoffScore: number;
}

export interface KkhtCompactGroupStat {
  term: string;
  schoolCode: SchoolCode;
  programCode: string;
  cohort?: string;
  totalAwards: number;
  tierCounts: Record<ScholarshipTier, number>;
  tiers: Partial<Record<ScholarshipTier, KkhtTierStats>>;
  gpaCounts: number[];
}

export interface KkhtProgramDirectoryEntry {
  programCode: string;
  schoolCode: SchoolCode;
  majorDisplayName: string;
  programTier: ProgramTier;
  inProgramsMaster: boolean;
  cohorts: string[];
  terms: string[];
  totalAwardsAllTerms: number;
}

export interface KkhtExplorerDataset {
  overview: KkhtOverviewData;
  programs: KkhtProgramDirectoryEntry[];
  byMajorAllCohorts: KkhtCompactGroupStat[];
  byMajorAndCohort: KkhtCompactGroupStat[];
  cutoffs2020: KkhtCutoff2020Row[];
}

export interface ProgramKkhtBundle {
  program: KkhtProgramDirectoryEntry;
  terms: KkhtTermSummary[];
  allCohorts: KkhtCompactGroupStat[];
  byCohort: KkhtCompactGroupStat[];
  cutoffs2020: KkhtCutoff2020Row[];
}

export interface TermMeta {
  term: string;
  startYear: number;
  academicYear: string;
  semester: 1 | 2;
  semesterLabel: "Kỳ 1" | "Kỳ 2";
  shortLabel: string;
  sortKey: number;
}

export interface MajorTermTierPoint {
  tier: ScholarshipTier;
  dataKind: KkhtDataKind;
  cutoffGpa: number;
  p25Gpa?: number;
  medianGpa: number;
  avgGpa?: number;
  p75Gpa?: number;
  maxGpa: number;
  minDrl: number;
  avgDrl?: number;
  count: number;
  cohortCount?: number;
  minAmountVnd?: number;
  medianAmountVnd?: number;
  avgAmountVnd?: number;
  maxAmountVnd?: number;
}

export interface MajorTermPoint {
  term: string;
  meta: TermMeta;
  dataKind: KkhtDataKind;
  totalAwards: number;
  tierCounts: Record<ScholarshipTier, number>;
  tiers: Partial<Record<ScholarshipTier, MajorTermTierPoint>>;
  gpaCounts: number[];
  cohort?: string;
  evalStudySemester?: number;
}

export interface MajorStudySemesterSeriesResult {
  studySemester: number;
  points: MajorTermPoint[];
  availableStudySemesters: number[];
}

export interface AcademicYearGroup {
  academicYear: string;
  startYear: number;
  points: MajorTermPoint[];
}

export interface MajorTermSeriesResult {
  points: MajorTermPoint[];
  byAcademicYear: AcademicYearGroup[];
  availableYears: string[];
  availableCohorts: string[];
}

export interface CrossMajorComparisonRow {
  programCode: string;
  majorDisplayName: string;
  schoolCode: SchoolCode;
  programTier: ProgramTier;
  inProgramsMaster: boolean;
  cutoffGpa: number;
  medianGpa: number;
  maxGpa: number;
  minDrl: number;
  tierCount: number;
  totalAwards: number;
  avgAmountVnd?: number;
  dataKind: KkhtDataKind;
}

export type EligibilityStatus =
  | "safe"
  | "competitive"
  | "below_cutoff"
  | "no_tier_data";

export interface TermEligibilityEvaluation {
  term: string;
  meta: TermMeta;
  dataKind: KkhtDataKind;
  status: EligibilityStatus;
  evaluatedTier: ScholarshipTier;
  cutoffGpa?: number;
  medianGpa?: number;
  maxGpa?: number;
  minDrl?: number;
  gpaDeltaFromCutoff?: number;
  gpaDeltaFromMedian?: number;
  fallbackTier?: ScholarshipTier | null;
}

export interface KkhtEligibilityResult {
  valid: boolean;
  error?: string;
  ruleEligibleTier: ScholarshipTier | null;
  evaluations: TermEligibilityEvaluation[];
}
