import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildCrossMajorComparison,
  buildMajorStudySemesterSeries,
  buildMajorTermSeries,
  computeEvalStudySemester,
  evaluateKkhtEligibility,
  getEvalTermCode,
  getRuleEligibleTier,
  KKHT_GPA_BUCKET_LABELS,
  parseTermMeta,
  sortTermsChronologically,
} from "@/lib/calculators/scholarship";
import type {
  KkhtCompactGroupStat,
  KkhtCutoff2020Row,
  KkhtExplorerDataset,
  KkhtOverviewData,
} from "@/types/hust";

function makeFixtureDataset(): KkhtExplorerDataset {
  const overview: KkhtOverviewData = {
    generatedAt: "2026-12-25T00:00:00Z",
    privacyNotice: "Anonymized only",
    kkhtRules: {
      tiers: [
        { tier: "A", label: "Xuất sắc", minGpa: 3.6, minDrl: 90, tuitionMultiplier: 1.5 },
        { tier: "B", label: "Giỏi", minGpa: 3.2, minDrl: 80, tuitionMultiplier: 1.2 },
        { tier: "C", label: "Khá", minGpa: 2.5, minDrl: 65, tuitionMultiplier: 1.0 },
      ],
      generalConditions: [],
    },
    terms: [],
    unavailableTerms: [],
  };

  const byMajorAllCohorts: KkhtCompactGroupStat[] = [
    {
      term: "2025.1",
      schoolCode: "soict",
      programCode: "IT1",
      totalAwards: 40,
      tierCounts: { A: 30, B: 8, C: 2 },
      tiers: {
        A: { count: 30, minGpa: 3.75, p25Gpa: 3.82, medianGpa: 3.9, avgGpa: 3.88, p75Gpa: 3.96, maxGpa: 4.0, minDrl: 90, medianDrl: 95, avgDrl: 94.5, maxDrl: 100 },
        B: { count: 8, minGpa: 3.45, p25Gpa: 3.5, medianGpa: 3.55, avgGpa: 3.56, p75Gpa: 3.6, maxGpa: 3.65, minDrl: 80, medianDrl: 85, avgDrl: 85, maxDrl: 90 },
        C: { count: 2, minGpa: 3.1, p25Gpa: 3.12, medianGpa: 3.15, avgGpa: 3.15, p75Gpa: 3.18, maxGpa: 3.2, minDrl: 65, medianDrl: 70, avgDrl: 70, maxDrl: 75 },
      },
      gpaCounts: [0, 2, 0, 8, 5, 15, 10],
    },
    {
      term: "2025.2",
      schoolCode: "soict",
      programCode: "IT1",
      totalAwards: 60,
      tierCounts: { A: 45, B: 12, C: 3 },
      tiers: {
        A: {
          count: 45,
          minGpa: 3.72,
          p25Gpa: 3.8,
          medianGpa: 3.88,
          avgGpa: 3.86,
          p75Gpa: 3.95,
          maxGpa: 4.0,
          minDrl: 90,
          medianDrl: 95,
          avgDrl: 95.2,
          maxDrl: 100,
          minAmountVnd: 20_000_000,
          medianAmountVnd: 28_000_000,
          avgAmountVnd: 29_500_000,
          maxAmountVnd: 40_000_000,
        },
        B: {
          count: 12,
          minGpa: 3.4,
          p25Gpa: 3.45,
          medianGpa: 3.52,
          avgGpa: 3.53,
          p75Gpa: 3.6,
          maxGpa: 3.7,
          minDrl: 80,
          medianDrl: 84,
          avgDrl: 84.2,
          maxDrl: 89,
          minAmountVnd: 15_000_000,
          medianAmountVnd: 20_000_000,
          avgAmountVnd: 21_000_000,
          maxAmountVnd: 27_000_000,
        },
      },
      gpaCounts: [0, 0, 3, 12, 10, 20, 15],
    },
    {
      term: "2025.2",
      schoolCode: "seee",
      programCode: "EE2",
      totalAwards: 100,
      tierCounts: { A: 70, B: 20, C: 10 },
      tiers: {
        A: {
          count: 70,
          minGpa: 3.65,
          p25Gpa: 3.75,
          medianGpa: 3.84,
          avgGpa: 3.82,
          p75Gpa: 3.92,
          maxGpa: 4.0,
          minDrl: 90,
          medianDrl: 94,
          avgDrl: 94,
          maxDrl: 100,
          minAmountVnd: 18_000_000,
          medianAmountVnd: 24_000_000,
          avgAmountVnd: 25_000_000,
          maxAmountVnd: 35_000_000,
        },
      },
      gpaCounts: [2, 3, 5, 20, 25, 30, 15],
    },
  ];

  const byMajorAndCohort: KkhtCompactGroupStat[] = [
    {
      term: "2025.2",
      schoolCode: "soict",
      programCode: "IT1",
      cohort: "K68",
      totalAwards: 20,
      tierCounts: { A: 15, B: 5, C: 0 },
      tiers: {
        A: {
          count: 15,
          minGpa: 3.78,
          p25Gpa: 3.82,
          medianGpa: 3.9,
          avgGpa: 3.89,
          p75Gpa: 3.96,
          maxGpa: 4.0,
          minDrl: 91,
          medianDrl: 95,
          avgDrl: 95,
          maxDrl: 100,
          minAmountVnd: 22_000_000,
          medianAmountVnd: 29_000_000,
          avgAmountVnd: 30_000_000,
          maxAmountVnd: 39_000_000,
        },
      },
      gpaCounts: [0, 0, 1, 4, 2, 8, 5],
    },
  ];

  const cutoffs2020: KkhtCutoff2020Row[] = [
    {
      term: "2020.1",
      cohort: "K63",
      schoolCode: "soict",
      programCode: "IT1",
      majorGroupCode: "IT1",
      majorDisplayName: "Khoa học máy tính",
      tier: "A",
      minGpaRule: 3.6,
      minDrlRule: 90,
      cutoffScore: 3.64,
    },
    {
      term: "2020.1",
      cohort: "K64",
      schoolCode: "soict",
      programCode: "IT1",
      majorGroupCode: "IT1",
      majorDisplayName: "Khoa học máy tính",
      tier: "A",
      minGpaRule: 3.6,
      minDrlRule: 90,
      cutoffScore: 3.72,
    },
    {
      term: "2020.2",
      cohort: "K64",
      schoolCode: "soict",
      programCode: "IT1",
      majorGroupCode: "IT1",
      majorDisplayName: "Khoa học máy tính",
      tier: "A",
      minGpaRule: 3.6,
      minDrlRule: 90,
      cutoffScore: 3.68,
    },
  ];

  return {
    overview,
    programs: [
      {
        programCode: "IT1",
        schoolCode: "soict",
        majorDisplayName: "Khoa học máy tính",
        programTier: "standard",
        inProgramsMaster: true,
        cohorts: ["K63", "K64", "K68"],
        terms: ["2020.1", "2020.2", "2025.1", "2025.2"],
        totalAwardsAllTerms: 100,
      },
      {
        programCode: "EE2",
        schoolCode: "seee",
        majorDisplayName: "Kỹ thuật điều khiển - Tự động hóa",
        programTier: "standard",
        inProgramsMaster: true,
        cohorts: ["K68"],
        terms: ["2025.2"],
        totalAwardsAllTerms: 100,
      },
    ],
    byMajorAllCohorts,
    byMajorAndCohort,
    cutoffs2020,
  };
}

describe("Term metadata & chronological sorting", () => {
  it("parses HUST academic year & semester labels correctly", () => {
    const m = parseTermMeta("2025.2");
    assert.deepEqual(m, {
      term: "2025.2",
      startYear: 2025,
      academicYear: "2025–2026",
      semester: 2,
      semesterLabel: "Kỳ 2",
      shortLabel: "Kỳ 2 · 25–26",
      sortKey: 20252,
    });
    assert.throws(() => parseTermMeta("2025.3"));
  });

  it("sorts mixed scholarship terms chronologically", () => {
    const sorted = sortTermsChronologically([
      "2026.1",
      "2020.2",
      "2025.2",
      "2023.2",
      "2020.1",
      "2025.1",
    ]);
    assert.deepEqual(sorted, [
      "2020.1",
      "2020.2",
      "2023.2",
      "2025.1",
      "2025.2",
      "2026.1",
    ]);
  });
});

describe("buildMajorTermSeries", () => {
  const ds = makeFixtureDataset();

  it("combines 2020 cutoffs and recipient stats with 2-tier academic year grouping", () => {
    const res = buildMajorTermSeries(ds, { programCode: "IT1" });
    assert.deepEqual(
      res.points.map((p) => p.term),
      ["2020.1", "2020.2", "2025.1", "2025.2"]
    );
    assert.deepEqual(res.availableYears, ["2020–2021", "2025–2026"]);
    assert.equal(res.byAcademicYear.length, 2);
    assert.equal(res.byAcademicYear[0].points.length, 2);
    assert.equal(res.byAcademicYear[1].points.length, 2);

    // 2020.1 aggregates across K63 (3.64) and K64 (3.72)
    const p20201 = res.points[0];
    assert.equal(p20201.dataKind, "official_cutoff_table");
    assert.equal(p20201.tiers.A?.cutoffGpa, 3.64);
    assert.equal(p20201.tiers.A?.medianGpa, 3.68);
    assert.equal(p20201.tiers.A?.maxGpa, 3.72);
    assert.equal(p20201.tiers.A?.cohortCount, 2);

    // 2025.2 preserves optional avgAmountVnd
    const p20252 = res.points[3];
    assert.equal(p20252.tiers.A?.avgAmountVnd, 29_500_000);
    assert.equal(p20252.gpaCounts.length, KKHT_GPA_BUCKET_LABELS.length);
  });

  it("filters by cohort, academic year, and semester", () => {
    const byYear = buildMajorTermSeries(ds, {
      programCode: "IT1",
      yearFilter: "2025–2026",
    });
    assert.deepEqual(byYear.points.map((p) => p.term), ["2025.1", "2025.2"]);

    const bySem2 = buildMajorTermSeries(ds, {
      programCode: "IT1",
      semesterFilter: 2,
    });
    assert.deepEqual(bySem2.points.map((p) => p.term), ["2020.2", "2025.2"]);

    const byCohort = buildMajorTermSeries(ds, {
      programCode: "IT1",
      cohort: "K68",
    });
    assert.deepEqual(byCohort.points.map((p) => p.term), ["2025.2"]);
    assert.equal(byCohort.points[0].tiers.A?.cutoffGpa, 3.78);
  });

  it("returns empty series gracefully for unknown program codes", () => {
    const res = buildMajorTermSeries(ds, { programCode: "UNKNOWN-99" });
    assert.deepEqual(res.points, []);
    assert.deepEqual(res.byAcademicYear, []);
    assert.deepEqual(res.availableYears, []);
    assert.deepEqual(res.availableCohorts, []);
  });
});

describe("computeEvalStudySemester & buildMajorStudySemesterSeries", () => {
  it("maps HUST grant term + cohort to exact evaluated study semester (1..9)", () => {
    assert.equal(computeEvalStudySemester("2025.2", "K70"), 1);
    assert.equal(computeEvalStudySemester("2026.1", "K70"), 2);
    assert.equal(computeEvalStudySemester("2025.2", "K69"), 3);
    assert.equal(computeEvalStudySemester("2025.2", "K66"), 9);
    assert.equal(computeEvalStudySemester("2020.2", "K65"), 1);
    assert.equal(computeEvalStudySemester("2020.1", "K61"), 8);
    assert.equal(computeEvalStudySemester("2020.2", "K61"), 9);
    assert.equal(computeEvalStudySemester("2025.2", "INVALID"), null);
    assert.equal(getEvalTermCode("2025.2"), "2025.1");
    assert.equal(getEvalTermCode("2026.1"), "2025.2");
  });

  it("groups major cutoffs chronologically by study semester with cohort attached", () => {
    const ds = makeFixtureDataset();
    // In fixture: 2020.1 K63 -> Kỳ 4, 2020.1 K64 -> Kỳ 2, 2020.2 K64 -> Kỳ 3, 2025.2 K68 -> Kỳ 5
    const sem2 = buildMajorStudySemesterSeries(ds, {
      programCode: "IT1",
      studySemester: 2,
    });
    assert.deepEqual(sem2.availableStudySemesters, [2, 3, 4, 5]);
    assert.equal(sem2.points.length, 1);
    assert.equal(sem2.points[0].term, "2020.1");
    assert.equal(sem2.points[0].cohort, "K64");
    assert.equal(sem2.points[0].evalStudySemester, 2);

    const sem5 = buildMajorStudySemesterSeries(ds, {
      programCode: "IT1",
      studySemester: 5,
    });
    assert.equal(sem5.points.length, 1);
    assert.equal(sem5.points[0].term, "2025.2");
    assert.equal(sem5.points[0].cohort, "K68");
    assert.equal(sem5.points[0].tiers.A?.cutoffGpa, 3.78);
  });
});

describe("buildCrossMajorComparison", () => {
  const ds = makeFixtureDataset();

  it("sorts recipient terms by cutoffGpa, medianGpa, and awards with school filter", () => {
    const byCutoff = buildCrossMajorComparison(ds, {
      term: "2025.2",
      tier: "A",
      sortBy: "cutoffGpa",
    });
    assert.deepEqual(byCutoff.map((r) => r.programCode), ["IT1", "EE2"]);
    assert.equal(byCutoff[0].avgAmountVnd, 29_500_000);

    const byAwards = buildCrossMajorComparison(ds, {
      term: "2025.2",
      tier: "A",
      sortBy: "awards",
    });
    assert.deepEqual(byAwards.map((r) => r.programCode), ["EE2", "IT1"]);

    const onlySeee = buildCrossMajorComparison(ds, {
      term: "2025.2",
      tier: "A",
      schoolCode: "seee",
    });
    assert.deepEqual(onlySeee.map((r) => r.programCode), ["EE2"]);
  });

  it("supports official 2020 cutoff terms", () => {
    const rows = buildCrossMajorComparison(ds, {
      term: "2020.1",
      tier: "A",
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].programCode, "IT1");
    assert.equal(rows[0].cutoffGpa, 3.64);
    assert.equal(rows[0].dataKind, "official_cutoff_table");
  });
});

describe("evaluateKkhtEligibility", () => {
  const ds = makeFixtureDataset();
  const series = buildMajorTermSeries(ds, { programCode: "IT1" }).points;

  it("enforces exact HUST KKHT rule floor boundaries", () => {
    assert.equal(getRuleEligibleTier(3.6, 90), "A");
    assert.equal(getRuleEligibleTier(3.59, 90), "B");
    assert.equal(getRuleEligibleTier(3.6, 89), "B");
    assert.equal(getRuleEligibleTier(3.2, 80), "B");
    assert.equal(getRuleEligibleTier(3.19, 80), "C");
    assert.equal(getRuleEligibleTier(2.5, 65), "C");
    assert.equal(getRuleEligibleTier(2.49, 100), null);
    assert.equal(getRuleEligibleTier(4.0, 64), null);
  });

  it("rejects out-of-range or NaN inputs safely", () => {
    assert.equal(evaluateKkhtEligibility({ gpa: -0.1, drl: 90 }, series).valid, false);
    assert.equal(evaluateKkhtEligibility({ gpa: 4.01, drl: 90 }, series).valid, false);
    assert.equal(evaluateKkhtEligibility({ gpa: 3.8, drl: 101 }, series).valid, false);
    assert.equal(evaluateKkhtEligibility({ gpa: Number.NaN, drl: 90 }, series).valid, false);
  });

  it("classifies safe, competitive, and below_cutoff with fallbackTier", () => {
    const safeRes = evaluateKkhtEligibility({ gpa: 3.92, drl: 95 }, series);
    assert.equal(safeRes.ruleEligibleTier, "A");
    assert.equal(safeRes.evaluations.find((e) => e.term === "2025.2")?.status, "safe");

    const compRes = evaluateKkhtEligibility({ gpa: 3.73, drl: 92 }, series);
    assert.equal(compRes.evaluations.find((e) => e.term === "2025.2")?.status, "competitive");
    assert.equal(compRes.evaluations.find((e) => e.term === "2025.1")?.status, "below_cutoff");
    assert.equal(compRes.evaluations.find((e) => e.term === "2025.1")?.fallbackTier, "B");
  });
});

describe("Real normalized KKHT dataset integrity & Zero PII", () => {
  it("loads 2025.2 (1888 awards: 1343 A, 456 B, 89 C), total 6365, and contains zero PII", () => {
    const dataDir = path.resolve(process.cwd(), "..", "data", "normalized", "scholarships");
    const overviewRaw = fs.readFileSync(path.join(dataDir, "kkht_overview.json"), "utf-8");
    const statsRaw = fs.readFileSync(path.join(dataDir, "kkht_stats_by_major_cohort.json"), "utf-8");
    const cutoffsRaw = fs.readFileSync(path.join(dataDir, "kkht_cutoffs_2020.json"), "utf-8");

    const overview = JSON.parse(overviewRaw) as KkhtOverviewData;
    const stats = JSON.parse(statsRaw) as { totalRecordsAggregated: number; byMajorAllCohorts: Array<{ term: string; tierCounts: Record<string, number> }> };
    const t252 = overview.terms.find((t) => t.term === "2025.2");
    assert.ok(t252, "2025.2 should be present in kkht_overview.json");
    assert.equal(t252.totalAwards, 1888);
    assert.deepEqual(t252.tierCounts, { A: 1343, B: 456, C: 89 });
    assert.equal(
      overview.unavailableTerms.some((u) => u.term === "2025.2"),
      false,
      "2025.2 must be removed from unavailableTerms"
    );
    assert.equal(stats.totalRecordsAggregated, 6365);

    const forbiddenKeys = new Set(["mssv", "studentid", "fullname", "hoten", "ho_ten", "ho_va_ten"]);
    const studentIdRe = /\b20[12][0-9]{5,6}\b/;

    function scan(obj: unknown, label: string): void {
      if (obj && typeof obj === "object") {
        if (Array.isArray(obj)) {
          for (const item of obj) scan(item, label);
        } else {
          for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
            assert.equal(forbiddenKeys.has(k.toLowerCase()), false, `Forbidden key ${k} in ${label}`);
            scan(v, label);
          }
        }
      } else if (typeof obj === "string") {
        assert.equal(studentIdRe.test(obj), false, `Potential student ID in ${label}: ${obj}`);
      }
    }

    scan(overview, "kkht_overview.json");
    scan(stats, "kkht_stats_by_major_cohort.json");
    scan(JSON.parse(cutoffsRaw), "kkht_cutoffs_2020.json");
  });
});
