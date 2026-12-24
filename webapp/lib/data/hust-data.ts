import fs from "node:fs/promises";
import path from "node:path";
import { cacheLife } from "next/cache";
import courseRoadmapMetaRaw from "./course-roadmap-meta.json";
import type {
  CourseDetail,
  ProgramCurriculum,
  ProgramsMasterData,
  ProgramSummary,
  TuitionScheduleData,
} from "@/types/hust";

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
