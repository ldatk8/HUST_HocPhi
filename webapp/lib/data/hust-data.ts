import fs from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import courseRoadmapMetaRaw from "./course-roadmap-meta.json";
import type {
  CourseDetail,
  KkhtCompactGroupStat,
  KkhtCutoff2020Row,
  KkhtExplorerDataset,
  KkhtOverviewData,
  KkhtProgramDirectoryEntry,
  KkhtTierStats,
  MinimalCatalogCourse,
  ProgramCurriculum,
  ProgramKkhtBundle,
  ProgramsMasterData,
  ProgramSummary,
  ProgramTier,
  ScholarshipTier,
  SchoolCode,
  TimetableDataset,
  TimetableIndexData,
  TuitionScheduleData,
} from "@/types/hust";
import { sortTermsChronologically } from "@/lib/calculators/scholarship";

async function resolveDataDir(): Promise<string> {
  const candidates = [
    path.resolve(process.cwd(), "..", "data", "normalized"),
    path.resolve(process.cwd(), "data", "normalized"),
  ];

  for (const candidate of candidates) {
    try {
      await fs.access(path.join(candidate, "programs_master.json"));
      return candidate;
    } catch {
      // Try next candidate
    }
  }

  throw new Error(
    `Cannot locate normalized HUST data directory. Checked: ${candidates.join(", ")}`
  );
}

async function readJsonFile<T>(relativeSegments: string[]): Promise<T> {
  const dataDir = await resolveDataDir();
  const filePath = path.join(/*turbopackIgnore: true*/ dataDir, ...relativeSegments);
  const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, "utf-8");
  return JSON.parse(raw) as T;
}

export async function getProgramsMaster(): Promise<ProgramsMasterData> {
  "use cache";
  cacheLife("max");
  return readJsonFile<ProgramsMasterData>(["programs_master.json"]);
}

export async function getProgramSummaryByCode(
  code: string
): Promise<ProgramSummary | null> {
  "use cache";
  cacheLife("max");
  const master = await getProgramsMaster();
  const normalized = decodeURIComponent(code).trim().toUpperCase();
  return (
    master.programs.find(
      (p) =>
        p.programCode.toUpperCase() === normalized ||
        p.aliases.some((alias) => alias.toUpperCase() === normalized)
    ) ?? null
  );
}

export async function getProgramCurriculum(
  code: string
): Promise<ProgramCurriculum | null> {
  "use cache";
  cacheLife("max");
  const summary = await getProgramSummaryByCode(code);
  if (!summary) {
    return null;
  }

  // Validate against known curriculumFile from programs_master to avoid unsafe path resolution
  const safeFileName = path.basename(summary.curriculumFile);
  return readJsonFile<ProgramCurriculum>(["curricula", safeFileName]);
}

export async function getTuitionSchedule(): Promise<TuitionScheduleData> {
  "use cache";
  cacheLife("max");
  return readJsonFile<TuitionScheduleData>(["tuition", "tuition_schedule.json"]);
}

export interface CourseRoadmapMeta {
  prereq: string;
  precourse: string;
  coreq: string;
  obj: string;
  content: string;
}

const courseRoadmapMetaMap = courseRoadmapMetaRaw as Record<
  string,
  CourseRoadmapMeta
>;

export async function getCourseRoadmapMeta(
  courseIds: string[]
): Promise<Record<string, CourseRoadmapMeta>> {
  const result: Record<string, CourseRoadmapMeta> = {};
  for (const rawId of courseIds) {
    const id = rawId.trim().toUpperCase();
    if (!id) continue;
    const meta = courseRoadmapMetaMap[id];
    if (meta) {
      result[id] = meta;
    }
  }
  return result;
}

let courseDetailsCache: Record<string, CourseDetail> | null = null;

export async function getCourseDetail(
  code: string
): Promise<CourseDetail | null> {
  const normalized = decodeURIComponent(code).trim().toUpperCase();
  if (!normalized) return null;

  if (!courseDetailsCache) {
    const file = await readJsonFile<{ courses: Record<string, CourseDetail> }>([
      "courses",
      "course_details.json",
    ]);
    courseDetailsCache = file.courses ?? {};
  }

  return courseDetailsCache[normalized] ?? null;
}

export async function getTimetableIndex(): Promise<TimetableIndexData> {
  "use cache";
  cacheLife("max");
  return readJsonFile<TimetableIndexData>(["timetable", "timetable_index.json"]);
}

let defaultTimetableCache: TimetableDataset | null = null;

export async function getDefaultTimetable(): Promise<TimetableDataset> {
  if (!defaultTimetableCache) {
    defaultTimetableCache = await readJsonFile<TimetableDataset>([
      "timetable",
      "timetable_20262.json",
    ]);
  }
  return defaultTimetableCache;
}

export async function getCoursesCatalogMinimal(): Promise<MinimalCatalogCourse[]> {
  "use cache";
  cacheLife("max");
  const raw = await readJsonFile<{
    courses: Record<
      string,
      {
        courseId?: string;
        nameVi?: string;
        nameEn?: string;
        credits?: number | null;
        creditInfo?: string;
        tchpStandard?: number | null;
      }
    >;
  }>(["courses", "courses_catalog.json"]);

  const out: MinimalCatalogCourse[] = [];
  for (const [key, item] of Object.entries(raw.courses ?? {})) {
    out.push({
      courseId: (item.courseId || key).toUpperCase(),
      nameVi: item.nameVi || "",
      nameEn: item.nameEn || "",
      credits: typeof item.credits === "number" ? item.credits : 0,
      creditInfo: item.creditInfo || "",
      tchpStandard:
        typeof item.tchpStandard === "number" ? item.tchpStandard : 0,
    });
  }
  out.sort((a, b) => a.courseId.localeCompare(b.courseId));
  return out;
}

interface RawKkhtGroupStat {
  term: string;
  schoolCode: SchoolCode;
  schoolName: string;
  programCode: string;
  majorGroupCode: string;
  majorDisplayName: string;
  programTier: ProgramTier;
  cohort?: string;
  totalAwards: number;
  tierCounts: Record<ScholarshipTier, number>;
  tiers: Partial<Record<ScholarshipTier, KkhtTierStats>>;
  gpaDistribution: Array<{ range: string; min: number; max: number; count: number }>;
}

interface RawKkhtStatsFile {
  generatedAt: string;
  privacyNotice: string;
  totalRecordsAggregated: number;
  byMajorAndCohort: RawKkhtGroupStat[];
  byMajorAllCohorts: RawKkhtGroupStat[];
}

interface RawKkhtCutoffsFile {
  generatedAt: string;
  terms: Record<string, Array<KkhtCutoff2020Row & { schoolName: string; rawMajorName: string }>>;
}

function toCompactGroupStat(raw: RawKkhtGroupStat): KkhtCompactGroupStat {
  return {
    term: raw.term,
    schoolCode: raw.schoolCode,
    programCode: raw.programCode,
    ...(raw.cohort ? { cohort: raw.cohort } : {}),
    totalAwards: raw.totalAwards,
    tierCounts: raw.tierCounts,
    tiers: raw.tiers,
    gpaCounts: raw.gpaDistribution.map((b) => b.count),
  };
}

export async function getKkhtOverview(): Promise<KkhtOverviewData> {
  "use cache";
  cacheLife("max");
  return readJsonFile<KkhtOverviewData>(["scholarships", "kkht_overview.json"]);
}

export async function getKkhtExplorerDataset(): Promise<KkhtExplorerDataset> {
  "use cache";
  cacheLife("max");

  const [overview, statsRaw, cutoffsRaw, master] = await Promise.all([
    readJsonFile<KkhtOverviewData>(["scholarships", "kkht_overview.json"]),
    readJsonFile<RawKkhtStatsFile>(["scholarships", "kkht_stats_by_major_cohort.json"]),
    readJsonFile<RawKkhtCutoffsFile>(["scholarships", "kkht_cutoffs_2020.json"]),
    getProgramsMaster(),
  ]);

  const masterMap = new Map<string, ProgramSummary>(
    master.programs.map((p) => [p.programCode.toUpperCase(), p])
  );

  const byMajorAllCohorts = statsRaw.byMajorAllCohorts.map(toCompactGroupStat);
  const byMajorAndCohort = statsRaw.byMajorAndCohort.map(toCompactGroupStat);

  const cutoffs2020: KkhtCutoff2020Row[] = [];
  for (const [termKey, rows] of Object.entries(cutoffsRaw.terms ?? {})) {
    for (const r of rows) {
      cutoffs2020.push({
        term: r.term || termKey,
        cohort: r.cohort,
        schoolCode: r.schoolCode,
        programCode: r.programCode,
        majorGroupCode: r.majorGroupCode,
        majorDisplayName: r.majorDisplayName,
        tier: r.tier,
        minGpaRule: r.minGpaRule,
        minDrlRule: r.minDrlRule,
        cutoffScore: r.cutoffScore,
      });
    }
  }

  // Build program directory preferring official names from programs_master.json
  const dirAcc = new Map<
    string,
    {
      programCode: string;
      schoolCode: SchoolCode;
      majorDisplayName: string;
      programTier: ProgramTier;
      inProgramsMaster: boolean;
      cohorts: Set<string>;
      terms: Set<string>;
      totalAwardsAllTerms: number;
    }
  >();

  const ensureEntry = (
    programCode: string,
    schoolCode: SchoolCode,
    fallbackName: string,
    fallbackTier: ProgramTier
  ) => {
    const key = programCode.toUpperCase();
    const existing = dirAcc.get(key);
    if (existing) return existing;
    const m = masterMap.get(key);
    const created = {
      programCode: m ? m.programCode : programCode,
      schoolCode: m ? m.schoolCode : schoolCode,
      majorDisplayName: m ? m.nameVi : fallbackName,
      programTier: m ? m.programTier : fallbackTier,
      inProgramsMaster: Boolean(m),
      cohorts: new Set<string>(),
      terms: new Set<string>(),
      totalAwardsAllTerms: 0,
    };
    dirAcc.set(key, created);
    return created;
  };

  for (const g of statsRaw.byMajorAllCohorts) {
    const entry = ensureEntry(
      g.programCode,
      g.schoolCode,
      g.majorDisplayName,
      g.programTier
    );
    entry.terms.add(g.term);
    entry.totalAwardsAllTerms += g.totalAwards;
  }

  for (const g of statsRaw.byMajorAndCohort) {
    const entry = ensureEntry(
      g.programCode,
      g.schoolCode,
      g.majorDisplayName,
      g.programTier
    );
    if (g.cohort) entry.cohorts.add(g.cohort);
    entry.terms.add(g.term);
  }

  for (const r of cutoffs2020) {
    const entry = ensureEntry(
      r.programCode,
      r.schoolCode,
      r.majorDisplayName,
      "standard"
    );
    entry.cohorts.add(r.cohort);
    entry.terms.add(r.term);
  }

  const programs: KkhtProgramDirectoryEntry[] = [...dirAcc.values()]
    .map((e) => ({
      programCode: e.programCode,
      schoolCode: e.schoolCode,
      majorDisplayName: e.majorDisplayName,
      programTier: e.programTier,
      inProgramsMaster: e.inProgramsMaster,
      cohorts: [...e.cohorts].sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
      terms: sortTermsChronologically([...e.terms]),
      totalAwardsAllTerms: e.totalAwardsAllTerms,
    }))
    .sort(
      (a, b) =>
        b.totalAwardsAllTerms - a.totalAwardsAllTerms ||
        a.programCode.localeCompare(b.programCode)
    );

  return {
    overview,
    programs,
    byMajorAllCohorts,
    byMajorAndCohort,
    cutoffs2020,
  };
}

export async function getProgramKkhtBundle(
  code: string
): Promise<ProgramKkhtBundle | null> {
  "use cache";
  cacheLife("max");

  const normalized = decodeURIComponent(code).trim().toUpperCase();
  if (!normalized) return null;

  const dataset = await getKkhtExplorerDataset();
  const program = dataset.programs.find(
    (p) => p.programCode.toUpperCase() === normalized
  );
  if (!program) return null;

  const allCohorts = dataset.byMajorAllCohorts.filter(
    (g) => g.programCode.toUpperCase() === normalized
  );
  const byCohort = dataset.byMajorAndCohort.filter(
    (g) => g.programCode.toUpperCase() === normalized
  );
  const cutoffs2020 = dataset.cutoffs2020.filter(
    (r) => r.programCode.toUpperCase() === normalized
  );

  const termSet = new Set(program.terms);
  const terms = dataset.overview.terms.filter((t) => termSet.has(t.term));

  return {
    program,
    terms,
    allCohorts,
    byCohort,
    cutoffs2020,
  };
}
