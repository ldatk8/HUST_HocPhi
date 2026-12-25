import type {
  AcademicYearGroup,
  CrossMajorComparisonRow,
  KkhtCompactGroupStat,
  KkhtCutoff2020Row,
  KkhtEligibilityResult,
  KkhtExplorerDataset,
  MajorStudySemesterSeriesResult,
  MajorTermPoint,
  MajorTermSeriesResult,
  MajorTermTierPoint,
  ScholarshipTier,
  SchoolCode,
  TermEligibilityEvaluation,
  TermMeta,
} from "@/types/hust";

export const KKHT_GPA_BUCKET_LABELS = [
  "2.50 - 2.99",
  "3.00 - 3.19",
  "3.20 - 3.39",
  "3.40 - 3.59",
  "3.60 - 3.79",
  "3.80 - 3.94",
  "3.95 - 4.00",
] as const;

export const KKHT_TIER_ORDER: ScholarshipTier[] = ["A", "B", "C"];

const RULE_FLOORS: Record<ScholarshipTier, { minGpa: number; minDrl: number }> = {
  A: { minGpa: 3.6, minDrl: 90 },
  B: { minGpa: 3.2, minDrl: 80 },
  C: { minGpa: 2.5, minDrl: 65 },
};

function computeMedian(sortedValues: number[]): number {
  if (sortedValues.length === 0) return 0;
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 1) {
    return Number(sortedValues[mid].toFixed(2));
  }
  return Number(((sortedValues[mid - 1] + sortedValues[mid]) / 2).toFixed(2));
}

export function parseTermMeta(term: string): TermMeta {
  const match = /^(\d{4})\.([12])$/.exec(term.trim());
  if (!match) {
    throw new Error(`Invalid HUST term format: "${term}"`);
  }
  const startYear = Number(match[1]);
  const semester = Number(match[2]) as 1 | 2;
  const endYear = startYear + 1;
  const academicYear = `${startYear}–${endYear}`;
  const semesterLabel = semester === 1 ? "Kỳ 1" : "Kỳ 2";
  const shortStart = String(startYear).slice(-2);
  const shortEnd = String(endYear).slice(-2);

  return {
    term: `${startYear}.${semester}`,
    startYear,
    academicYear,
    semester,
    semesterLabel,
    shortLabel: `${semesterLabel} · ${shortStart}–${shortEnd}`,
    sortKey: startYear * 10 + semester,
  };
}

export function sortTermsChronologically(terms: string[]): string[] {
  return [...terms].sort((a, b) => parseTermMeta(a).sortKey - parseTermMeta(b).sortKey);
}

/**
 * Computes which study semester (1..12) is evaluated by a HUST KKHT grant term for a given cohort.
 * HUST grants KKHT in term `YYYY.S` based on GPA/ĐRL from the preceding semester.
 * Entry year = 1955 + cohortNumber (e.g. K70 -> 2025, so 2025.2 evaluates Kỳ 1).
 */
export function computeEvalStudySemester(term: string, cohort: string): number | null {
  const cohortMatch = /^K(\d{2})$/i.exec(cohort.trim());
  if (!cohortMatch) return null;
  let meta: TermMeta;
  try {
    meta = parseTermMeta(term);
  } catch {
    return null;
  }
  const entryYear = 1955 + Number(cohortMatch[1]);
  const evalSem = (meta.startYear - entryYear) * 2 + meta.semester - 1;
  if (evalSem < 1 || evalSem > 12) return null;
  return evalSem;
}

/**
 * Returns the preceding HUST academic term whose GPA/ĐRL is evaluated for `grantTerm`.
 * Example: "2025.2" -> "2025.1", "2026.1" -> "2025.2".
 */
export function getEvalTermCode(grantTerm: string): string {
  const meta = parseTermMeta(grantTerm);
  if (meta.semester === 2) {
    return `${meta.startYear}.1`;
  }
  return `${meta.startYear - 1}.2`;
}

function emptyTierCounts(): Record<ScholarshipTier, number> {
  return { A: 0, B: 0, C: 0 };
}

function buildRecipientTermPoint(group: KkhtCompactGroupStat): MajorTermPoint {
  const tiers: Partial<Record<ScholarshipTier, MajorTermTierPoint>> = {};
  for (const tier of KKHT_TIER_ORDER) {
    const t = group.tiers[tier];
    if (!t) continue;
    tiers[tier] = {
      tier,
      dataKind: "recipient_stats",
      cutoffGpa: t.minGpa,
      p25Gpa: t.p25Gpa,
      medianGpa: t.medianGpa,
      avgGpa: t.avgGpa,
      p75Gpa: t.p75Gpa,
      maxGpa: t.maxGpa,
      minDrl: t.minDrl,
      avgDrl: t.avgDrl,
      count: t.count,
      ...(t.minAmountVnd !== undefined ? { minAmountVnd: t.minAmountVnd } : {}),
      ...(t.medianAmountVnd !== undefined ? { medianAmountVnd: t.medianAmountVnd } : {}),
      ...(t.avgAmountVnd !== undefined ? { avgAmountVnd: t.avgAmountVnd } : {}),
      ...(t.maxAmountVnd !== undefined ? { maxAmountVnd: t.maxAmountVnd } : {}),
    };
  }

  return {
    term: group.term,
    meta: parseTermMeta(group.term),
    dataKind: "recipient_stats",
    totalAwards: group.totalAwards,
    tierCounts: {
      A: group.tierCounts.A ?? 0,
      B: group.tierCounts.B ?? 0,
      C: group.tierCounts.C ?? 0,
    },
    tiers,
    gpaCounts: [...group.gpaCounts],
  };
}

function buildCutoffTermPoint(term: string, rows: KkhtCutoff2020Row[]): MajorTermPoint {
  const tiers: Partial<Record<ScholarshipTier, MajorTermTierPoint>> = {};
  const tierCounts = emptyTierCounts();

  for (const tier of KKHT_TIER_ORDER) {
    const matching = rows.filter((r) => r.tier === tier);
    if (matching.length === 0) continue;
    const scores = matching.map((r) => r.cutoffScore).sort((a, b) => a - b);
    const minDrl = Math.min(...matching.map((r) => r.minDrlRule));
    tierCounts[tier] = matching.length;
    tiers[tier] = {
      tier,
      dataKind: "official_cutoff_table",
      cutoffGpa: scores[0],
      medianGpa: computeMedian(scores),
      maxGpa: scores[scores.length - 1],
      minDrl,
      count: matching.length,
      cohortCount: new Set(matching.map((r) => r.cohort)).size,
    };
  }

  return {
    term,
    meta: parseTermMeta(term),
    dataKind: "official_cutoff_table",
    totalAwards: 0,
    tierCounts,
    tiers,
    gpaCounts: KKHT_GPA_BUCKET_LABELS.map(() => 0),
  };
}

export function buildMajorTermSeries(
  source: Pick<
    KkhtExplorerDataset,
    "byMajorAllCohorts" | "byMajorAndCohort" | "cutoffs2020"
  >,
  options: {
    programCode: string;
    cohort?: string;
    yearFilter?: string;
    semesterFilter?: "all" | 1 | 2;
  }
): MajorTermSeriesResult {
  const programCode = options.programCode.trim().toUpperCase();
  const cohort = options.cohort?.trim() || "all";
  const yearFilter = options.yearFilter?.trim() || "all";
  const semesterFilter = options.semesterFilter ?? "all";

  if (!programCode) {
    return { points: [], byAcademicYear: [], availableYears: [], availableCohorts: [] };
  }

  const programAllStats = source.byMajorAllCohorts.filter(
    (g) => g.programCode.toUpperCase() === programCode
  );
  const programCohortStats = source.byMajorAndCohort.filter(
    (g) => g.programCode.toUpperCase() === programCode
  );
  const programCutoffs = source.cutoffs2020.filter(
    (r) => r.programCode.toUpperCase() === programCode
  );

  // Collect all cohorts available for this major across all terms
  const cohortSet = new Set<string>();
  for (const g of programCohortStats) {
    if (g.cohort) cohortSet.add(g.cohort);
  }
  for (const r of programCutoffs) {
    cohortSet.add(r.cohort);
  }
  const availableCohorts = [...cohortSet].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

  // Build full unfiltered chronological term list first to compute availableYears
  const allPoints: MajorTermPoint[] = [];

  if (cohort === "all") {
    for (const g of programAllStats) {
      allPoints.push(buildRecipientTermPoint(g));
    }
    const cutoffByTerm = new Map<string, KkhtCutoff2020Row[]>();
    for (const r of programCutoffs) {
      const list = cutoffByTerm.get(r.term) ?? [];
      list.push(r);
      cutoffByTerm.set(r.term, list);
    }
    for (const [term, rows] of cutoffByTerm.entries()) {
      allPoints.push(buildCutoffTermPoint(term, rows));
    }
  } else {
    for (const g of programCohortStats) {
      if (g.cohort === cohort) {
        allPoints.push(buildRecipientTermPoint(g));
      }
    }
    const cutoffByTerm = new Map<string, KkhtCutoff2020Row[]>();
    for (const r of programCutoffs) {
      if (r.cohort !== cohort) continue;
      const list = cutoffByTerm.get(r.term) ?? [];
      list.push(r);
      cutoffByTerm.set(r.term, list);
    }
    for (const [term, rows] of cutoffByTerm.entries()) {
      allPoints.push(buildCutoffTermPoint(term, rows));
    }
  }

  allPoints.sort((a, b) => a.meta.sortKey - b.meta.sortKey);

  const yearsMap = new Map<string, number>();
  for (const p of allPoints) {
    yearsMap.set(p.meta.academicYear, p.meta.startYear);
  }
  const availableYears = [...yearsMap.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([yr]) => yr);

  // Filter by academic year and semester
  const points = allPoints.filter((p) => {
    if (yearFilter !== "all" && p.meta.academicYear !== yearFilter) return false;
    if (semesterFilter !== "all" && p.meta.semester !== semesterFilter) return false;
    return true;
  });

  // Group filtered points by academic year for the 2-tier X-axis
  const yearGroupMap = new Map<string, AcademicYearGroup>();
  for (const p of points) {
    const existing = yearGroupMap.get(p.meta.academicYear);
    if (existing) {
      existing.points.push(p);
    } else {
      yearGroupMap.set(p.meta.academicYear, {
        academicYear: p.meta.academicYear,
        startYear: p.meta.startYear,
        points: [p],
      });
    }
  }
  const byAcademicYear = [...yearGroupMap.values()].sort(
    (a, b) => a.startYear - b.startYear
  );

  return {
    points,
    byAcademicYear,
    availableYears,
    availableCohorts,
  };
}

export function buildMajorStudySemesterSeries(
  source: Pick<KkhtExplorerDataset, "byMajorAndCohort" | "cutoffs2020">,
  options: {
    programCode: string;
    studySemester: number;
  }
): MajorStudySemesterSeriesResult {
  const programCode = options.programCode.trim().toUpperCase();
  const targetSem = options.studySemester;

  if (!programCode) {
    return {
      studySemester: targetSem,
      points: [],
      availableStudySemesters: [],
    };
  }

  const cohortStats = source.byMajorAndCohort.filter(
    (g) => g.programCode.toUpperCase() === programCode && Boolean(g.cohort)
  );
  const cutoffRows = source.cutoffs2020.filter(
    (r) => r.programCode.toUpperCase() === programCode
  );

  const semSet = new Set<number>();
  for (const g of cohortStats) {
    if (!g.cohort) continue;
    const es = computeEvalStudySemester(g.term, g.cohort);
    if (es !== null) semSet.add(es);
  }
  for (const r of cutoffRows) {
    const es = computeEvalStudySemester(r.term, r.cohort);
    if (es !== null) semSet.add(es);
  }

  const availableStudySemesters = [...semSet].sort((a, b) => a - b);

  const points: MajorTermPoint[] = [];

  for (const g of cohortStats) {
    if (!g.cohort) continue;
    const es = computeEvalStudySemester(g.term, g.cohort);
    if (es !== targetSem) continue;
    const pt = buildRecipientTermPoint(g);
    pt.cohort = g.cohort;
    pt.evalStudySemester = es;
    points.push(pt);
  }

  const cutoffsByTerm = new Map<string, KkhtCutoff2020Row[]>();
  for (const r of cutoffRows) {
    const es = computeEvalStudySemester(r.term, r.cohort);
    if (es !== targetSem) continue;
    const list = cutoffsByTerm.get(r.term) ?? [];
    list.push(r);
    cutoffsByTerm.set(r.term, list);
  }

  for (const [term, rows] of cutoffsByTerm.entries()) {
    const pt = buildCutoffTermPoint(term, rows);
    pt.cohort = rows[0]?.cohort;
    pt.evalStudySemester = targetSem;
    points.push(pt);
  }

  points.sort((a, b) => a.meta.sortKey - b.meta.sortKey);

  return {
    studySemester: targetSem,
    points,
    availableStudySemesters,
  };
}

export function buildCrossMajorComparison(
  dataset: KkhtExplorerDataset,
  options: {
    term: string;
    tier: ScholarshipTier;
    schoolCode?: "all" | SchoolCode;
    sortBy?: "cutoffGpa" | "medianGpa" | "awards";
  }
): CrossMajorComparisonRow[] {
  const { term, tier, schoolCode = "all", sortBy = "cutoffGpa" } = options;
  const programDirMap = new Map(
    dataset.programs.map((p) => [p.programCode.toUpperCase(), p])
  );

  const termMeta = parseTermMeta(term);
  const rows: CrossMajorComparisonRow[] = [];

  if (termMeta.startYear === 2020) {
    const cutoffs = dataset.cutoffs2020.filter(
      (r) =>
        r.term === term &&
        r.tier === tier &&
        (schoolCode === "all" || r.schoolCode === schoolCode)
    );
    const byProgram = new Map<string, KkhtCutoff2020Row[]>();
    for (const r of cutoffs) {
      const list = byProgram.get(r.programCode) ?? [];
      list.push(r);
      byProgram.set(r.programCode, list);
    }
    for (const [programCode, group] of byProgram.entries()) {
      const dir = programDirMap.get(programCode.toUpperCase());
      const scores = group.map((g) => g.cutoffScore).sort((a, b) => a - b);
      const minDrl = Math.min(...group.map((g) => g.minDrlRule));
      rows.push({
        programCode,
        majorDisplayName: dir?.majorDisplayName ?? group[0].majorDisplayName,
        schoolCode: group[0].schoolCode,
        programTier: dir?.programTier ?? "standard",
        inProgramsMaster: dir?.inProgramsMaster ?? false,
        cutoffGpa: scores[0],
        medianGpa: computeMedian(scores),
        maxGpa: scores[scores.length - 1],
        minDrl,
        tierCount: group.length,
        totalAwards: group.length,
        dataKind: "official_cutoff_table",
      });
    }
  } else {
    const stats = dataset.byMajorAllCohorts.filter(
      (g) =>
        g.term === term &&
        (schoolCode === "all" || g.schoolCode === schoolCode)
    );
    for (const g of stats) {
      const t = g.tiers[tier];
      if (!t) continue;
      const dir = programDirMap.get(g.programCode.toUpperCase());
      rows.push({
        programCode: g.programCode,
        majorDisplayName: dir?.majorDisplayName ?? g.programCode,
        schoolCode: g.schoolCode,
        programTier: dir?.programTier ?? "standard",
        inProgramsMaster: dir?.inProgramsMaster ?? false,
        cutoffGpa: t.minGpa,
        medianGpa: t.medianGpa,
        maxGpa: t.maxGpa,
        minDrl: t.minDrl,
        tierCount: t.count,
        totalAwards: g.totalAwards,
        ...(t.avgAmountVnd !== undefined ? { avgAmountVnd: t.avgAmountVnd } : {}),
        dataKind: "recipient_stats",
      });
    }
  }

  rows.sort((a, b) => {
    if (sortBy === "medianGpa") {
      return b.medianGpa - a.medianGpa || b.cutoffGpa - a.cutoffGpa || a.programCode.localeCompare(b.programCode);
    }
    if (sortBy === "awards") {
      return b.tierCount - a.tierCount || b.cutoffGpa - a.cutoffGpa || a.programCode.localeCompare(b.programCode);
    }
    return b.cutoffGpa - a.cutoffGpa || b.medianGpa - a.medianGpa || a.programCode.localeCompare(b.programCode);
  });

  return rows;
}

export function getRuleEligibleTier(gpa: number, drl: number): ScholarshipTier | null {
  for (const tier of KKHT_TIER_ORDER) {
    const floor = RULE_FLOORS[tier];
    if (gpa >= floor.minGpa && drl >= floor.minDrl) {
      return tier;
    }
  }
  return null;
}

export function evaluateKkhtEligibility(
  input: { gpa: number; drl: number },
  series: MajorTermPoint[]
): KkhtEligibilityResult {
  const { gpa, drl } = input;
  if (!Number.isFinite(gpa) || gpa < 0 || gpa > 4) {
    return {
      valid: false,
      error: "GPA phải nằm trong khoảng từ 0.00 đến 4.00.",
      ruleEligibleTier: null,
      evaluations: [],
    };
  }
  if (!Number.isFinite(drl) || drl < 0 || drl > 100) {
    return {
      valid: false,
      error: "Điểm rèn luyện (ĐRL) phải nằm trong khoảng từ 0 đến 100.",
      ruleEligibleTier: null,
      evaluations: [],
    };
  }

  const ruleEligibleTier = getRuleEligibleTier(gpa, drl);
  if (!ruleEligibleTier) {
    return {
      valid: true,
      ruleEligibleTier: null,
      evaluations: [],
    };
  }

  const tierIdx = KKHT_TIER_ORDER.indexOf(ruleEligibleTier);
  const candidateTiers = KKHT_TIER_ORDER.slice(tierIdx);

  const evaluations: TermEligibilityEvaluation[] = [...series]
    .sort((a, b) => b.meta.sortKey - a.meta.sortKey)
    .map((point) => {
      const target = point.tiers[ruleEligibleTier];
      if (!target) {
        return {
          term: point.term,
          meta: point.meta,
          dataKind: point.dataKind,
          status: "no_tier_data",
          evaluatedTier: ruleEligibleTier,
          fallbackTier: null,
        };
      }

      const gpaDeltaFromCutoff = Number((gpa - target.cutoffGpa).toFixed(2));
      const gpaDeltaFromMedian = Number((gpa - target.medianGpa).toFixed(2));

      let status: TermEligibilityEvaluation["status"];
      if (gpa >= target.medianGpa) {
        status = "safe";
      } else if (gpa >= target.cutoffGpa) {
        status = "competitive";
      } else {
        status = "below_cutoff";
      }

      let fallbackTier: ScholarshipTier | null = null;
      if (status === "below_cutoff") {
        for (const lower of candidateTiers.slice(1)) {
          const lt = point.tiers[lower];
          if (lt && gpa >= lt.cutoffGpa) {
            fallbackTier = lower;
            break;
          }
        }
      }

      return {
        term: point.term,
        meta: point.meta,
        dataKind: point.dataKind,
        status,
        evaluatedTier: ruleEligibleTier,
        cutoffGpa: target.cutoffGpa,
        medianGpa: target.medianGpa,
        maxGpa: target.maxGpa,
        minDrl: target.minDrl,
        gpaDeltaFromCutoff,
        gpaDeltaFromMedian,
        fallbackTier,
      };
    });

  return {
    valid: true,
    ruleEligibleTier,
    evaluations,
  };
}
