import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildDefaultTuitionSelection,
  calculateSelectedTuition,
  countSelectedQuotas,
  extractCurriculumModules,
  getCourseKey,
  groupCurriculumCourses,
  isPeCourse,
  isSoftSkillCandidate,
  isTechnicalWritingCourse,
  normalizeModuleLabel,
} from "@/lib/calculators/tuition";
import type { CurriculumCourse, ProgramCurriculum } from "@/types/hust";

function makeCourse(
  overrides: Partial<CurriculumCourse> & { courseId: string }
): CurriculumCourse {
  return {
    courseId: overrides.courseId,
    nameVi: overrides.nameVi ?? overrides.courseId,
    nameEn: overrides.nameEn ?? "",
    credits: overrides.credits ?? 3,
    creditInfo: overrides.creditInfo ?? "3(3-0-0-6)",
    tchp: overrides.tchp ?? 3,
    unitPriceVnd: overrides.unitPriceVnd ?? 700_000,
    estimatedTuitionVnd: overrides.estimatedTuitionVnd ?? 2_100_000,
    tchpRule: overrides.tchpRule ?? "hours_formula_1_1_1.5",
    examWeight: overrides.examWeight ?? 0.7,
    semester: overrides.semester ?? 1,
    block: overrides.block ?? "Cơ sở và cốt lõi ngành",
    subBlock: overrides.subBlock ?? "",
    mandatory: overrides.mandatory ?? true,
    requiredBlockCredits: overrides.requiredBlockCredits ?? null,
    outlineUrl: overrides.outlineUrl ?? "",
    matchedBy: overrides.matchedBy ?? "api_catalog",
  };
}

function makeCurriculum(courses: CurriculumCourse[]): ProgramCurriculum {
  return {
    programCode: "TEST1",
    nameVi: "Ngành Kiểm thử",
    nameEn: "Test Program",
    schoolCode: "soict",
    schoolName: "Trường CNTT&TT",
    programTier: "standard",
    language: "Tiếng Việt",
    durationYears: 4,
    totalCredits: 132,
    curriculumCompleteness: "full_semester_plan",
    overviewText: "",
    curriculumSummaryText: "",
    tuition: {
      billingMode: "tchp",
      unitPricePerTchp2026Vnd: 700_000,
      generalEdUnitPricePerTchp2026Vnd: 700_000,
      partnerFeePerYearVnd: 0,
      yearlyMinVnd: 30_000_000,
      yearlyMaxVnd: 38_000_000,
      semesterMinVnd: 15_000_000,
      semesterMaxVnd: 19_000_000,
      decisionRefs: ["12006/QĐ-ĐHBK"],
      computed: {
        method: "qd12006_tchp_weighted",
        totalRequiredCredits: 132,
        estimatedRequiredTchp: 190,
        totalDegreeTuitionVnd: 133_000_000,
        avgYearVnd: 33_250_000,
        avgSemesterVnd: 16_625_000,
        breakdownRows: [],
        formulaText: "",
        perSemesterEstimates: [],
      },
    },
    stemEligibility: {
      eligible: true,
      hustStemCode: null,
      group: null,
      stipendMonthlyVnd: 0,
      annualStipendVnd: 0,
    },
    courseCount: courses.length,
    listedCoursesTotalCredits: courses.reduce((s, c) => s + c.credits, 0),
    listedCoursesTotalTchp: courses.reduce((s, c) => s + c.tchp, 0),
    knowledgeBlocks: [],
    courses,
    coursesBySemester: { "1": courses },
    sourceUrls: [],
  };
}

describe("Default tuition selection (mandatory + 5 PE + 3 soft skills)", () => {
  it("selects all mandatory core + exact 5 PE + exact 3 soft skills and excludes MIL", () => {
    const courses: CurriculumCourse[] = [
      makeCourse({ courseId: "MI1111", credits: 4, tchp: 5, mandatory: true }),
      makeCourse({
        courseId: "IT2030",
        nameVi: "Technical Writing and Presentation",
        credits: 3,
        tchp: 4,
        block: "Kiến thức bổ trợ",
        mandatory: true,
      }),
      makeCourse({
        courseId: "MIL1210",
        credits: 0,
        tchp: 0,
        estimatedTuitionVnd: 0,
        tchpRule: "military_education_package",
        block: "Giáo dục Quốc phòng – An ninh",
        mandatory: true,
      }),
      // 7 PE courses (2 mandatory + 5 electives) -> must pick exactly 5
      makeCourse({ courseId: "PE1014", credits: 1, tchp: 1.5, estimatedTuitionVnd: 1_050_000, block: "Giáo dục thể chất", mandatory: true }),
      makeCourse({ courseId: "PE1024", credits: 1, tchp: 1.5, estimatedTuitionVnd: 1_050_000, block: "Giáo dục thể chất", mandatory: true }),
      makeCourse({ courseId: "PE1015", credits: 0, tchp: 1.5, estimatedTuitionVnd: 1_050_000, block: "Giáo dục thể chất", mandatory: false }),
      makeCourse({ courseId: "PE2101", credits: 0, tchp: 1.5, estimatedTuitionVnd: 1_050_000, block: "Giáo dục thể chất", mandatory: false }),
      makeCourse({ courseId: "PE2201", credits: 0, tchp: 1.5, estimatedTuitionVnd: 1_050_000, block: "Giáo dục thể chất", mandatory: false }),
      makeCourse({ courseId: "PE2301", credits: 0, tchp: 1.5, estimatedTuitionVnd: 1_050_000, block: "Giáo dục thể chất", mandatory: false }),
      makeCourse({ courseId: "PE2401", credits: 0, tchp: 1.5, estimatedTuitionVnd: 1_050_000, block: "Giáo dục thể chất", mandatory: false }),
      // 6 soft-skill courses (even if marked mandatory: true in raw PDF) -> must pick exactly 3
      makeCourse({ courseId: "EM1010", credits: 2, tchp: 2, block: "Kiến thức bổ trợ", mandatory: true }),
      makeCourse({ courseId: "EM1180", credits: 2, tchp: 2, block: "Kiến thức bổ trợ", mandatory: true }),
      makeCourse({ courseId: "ED3280", credits: 2, tchp: 2, block: "Kiến thức bổ trợ", mandatory: true }),
      makeCourse({ courseId: "ED3220", credits: 2, tchp: 2, block: "Kiến thức bổ trợ", mandatory: true }),
      makeCourse({ courseId: "ET3262", credits: 2, tchp: 2, block: "Kiến thức bổ trợ", mandatory: true }),
      makeCourse({ courseId: "CH2021", credits: 2, tchp: 2, block: "Kiến thức bổ trợ", mandatory: true }),
      // Module elective course -> NOT auto-selected
      makeCourse({
        courseId: "IT4490",
        credits: 3,
        tchp: 4,
        block: "Tự chọn theo định hướng ứng dụng",
        subBlock: "Mô đun 1: Định hướng Công nghệ phần mềm",
        mandatory: false,
      }),
    ];

    const res = buildDefaultTuitionSelection(makeCurriculum(courses));
    assert.deepEqual(res.mandatoryCoreKeys, ["MI1111", "IT2030"]);
    assert.equal(res.peTargetCount, 5);
    assert.equal(res.peKeys.length, 5);
    assert.ok(res.peKeys.includes("PE1014"));
    assert.ok(res.peKeys.includes("PE1024"));
    assert.equal(res.softSkillTargetCount, 3);
    assert.deepEqual(res.softSkillKeys, ["ED3220", "ED3280", "EM1180"]);
    assert.ok(!res.selectedKeys.has("MIL1210"));
    assert.ok(!res.selectedKeys.has("IT4490"));

    const quotas = countSelectedQuotas(courses, res.selectedKeys, res);
    assert.equal(quotas.mandatoryCoreSelected, 2);
    assert.equal(quotas.peSelected, 5);
    assert.equal(quotas.softSkillSelected, 3);
    assert.equal(quotas.totalSelected, 10);

    const calc = calculateSelectedTuition(courses, res.selectedKeys, {
      studyMultiplier: 1,
      includePartnerFeeSemester: false,
      partnerFeePerYearVnd: 0,
      majorUnitPriceVnd: 700_000,
    });
    assert.equal(calc.selectedCount, 10);
    assert.equal(calc.militaryPackageCount, 0);
  });

  it("identifies Technical Writing separately from soft-skill electives", () => {
    const tw = makeCourse({
      courseId: "IT2030",
      nameVi: "Technical Writing and Presentation",
      credits: 3,
      block: "Kiến thức bổ trợ",
    });
    const sk = makeCourse({
      courseId: "ED3220E",
      nameVi: "Kỹ năng mềm",
      credits: 2,
      block: "Kiến thức bổ trợ",
    });
    assert.equal(isTechnicalWritingCourse(tw), true);
    assert.equal(isSoftSkillCandidate(tw), false);
    assert.equal(isSoftSkillCandidate(sk), true);
    assert.equal(isPeCourse(tw), false);
  });
});

describe("Module label normalization & extraction", () => {
  it("normalizes noisy HUST PDF module & concentration labels", () => {
    assert.deepEqual(
      normalizeModuleLabel("B3-1. Mô đun: Mô đun: Công nghệ Môi trường"),
      {
        title: "Mô đun: Công nghệ Môi trường",
        shortTag: "Mô đun",
        shortTitle: "Công nghệ Môi trường",
      }
    );
    assert.deepEqual(
      normalizeModuleLabel("Mô đun 1: Định hướng Công nghệ phần mềm"),
      {
        title: "Mô đun 1: Công nghệ phần mềm",
        shortTag: "MĐ 1",
        shortTitle: "Công nghệ phần mềm",
      }
    );
    assert.deepEqual(
      normalizeModuleLabel("Tự chọn định hướng/Concentration 1- Accounting"),
      {
        title: "Định hướng 1: Accounting",
        shortTag: "ĐH 1",
        shortTitle: "Accounting",
      }
    );
    assert.equal(normalizeModuleLabel("Ghi chú/Note"), null);
    assert.equal(normalizeModuleLabel("| Year 4 Semester 1 | SSH1151 |"), null);
    assert.equal(normalizeModuleLabel("Tự chọn"), null);
  });
});

describe("Real normalized 77-program regression check", () => {
  const curriculaDir = path.resolve(
    process.cwd(),
    "..",
    "data",
    "normalized",
    "curricula"
  );
  const files = fs
    .readdirSync(curriculaDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  it("loads all 77 curricula cleanly with exact 5 PE & 3 soft skills where applicable", () => {
    assert.equal(files.length, 77);

    for (const fname of files) {
      const curr = JSON.parse(
        fs.readFileSync(path.join(curriculaDir, fname), "utf-8")
      ) as ProgramCurriculum;

      const def = buildDefaultTuitionSelection(curr);
      assert.ok(
        def.selectedKeys.size > 0,
        `${curr.programCode}: default selection must not be empty`
      );

      if (curr.programCode === "TROY-IT") {
        assert.equal(def.peKeys.length, 0);
      } else {
        assert.equal(
          def.peKeys.length,
          5,
          `${curr.programCode}: expected exactly 5 default PE courses, got ${def.peKeys.length}`
        );
      }

      if (def.softSkillTotalAvailable >= 3) {
        assert.equal(
          def.softSkillKeys.length,
          3,
          `${curr.programCode}: expected exactly 3 default soft-skill courses, got ${def.softSkillKeys.length}`
        );
      }

      // Ensure zero MIL courses auto-selected
      for (const c of curr.courses) {
        if (c.tchpRule === "military_education_package") {
          assert.ok(
            !def.selectedKeys.has(getCourseKey(c)),
            `${curr.programCode}: MIL course ${c.courseId} should not be auto-selected`
          );
        }
      }

      // Ensure no noisy markdown-pipe or "Ghi chú" module headers leak into extractCurriculumModules
      const { modules } = extractCurriculumModules(curr);
      for (const m of modules) {
        assert.ok(
          !m.title.includes("|") && !/^ghi chú/i.test(m.title),
          `${curr.programCode}: noisy module title leaked: ${m.title}`
        );
      }
    }
  });

  it("IT1 exposes 5 distinct orientation modules and separates 6 soft skills cleanly", () => {
    const it1 = JSON.parse(
      fs.readFileSync(path.join(curriculaDir, "IT1.json"), "utf-8")
    ) as ProgramCurriculum;

    const def = buildDefaultTuitionSelection(it1);
    assert.equal(def.peKeys.length, 5);
    assert.equal(def.softSkillKeys.length, 3);
    assert.deepEqual(def.softSkillKeys, ["ED3220", "ED3280", "EM1180"]);
    assert.ok(def.selectedKeys.has("IT2030"), "IT2030 Technical Writing must stay selected");

    const grouped = groupCurriculumCourses(it1);
    assert.equal(grouped.modules.length, 5);
    assert.equal(grouped.modules[0].shortTag, "MĐ 1");
    assert.equal(grouped.modules[0].shortTitle, "Công nghệ phần mềm");
    assert.equal(grouped.softSkillPoolKeys.size, 6);

    const electiveBlock = grouped.knowledgeBlockGroups.find((g) =>
      g.title.includes("Tự chọn theo định hướng")
    );
    assert.ok(electiveBlock?.subGroups);
    const softSub = electiveBlock.subGroups.find((sg) => sg.kind === "soft_skills");
    const modSubs = electiveBlock.subGroups.filter((sg) => sg.kind === "module");
    assert.equal(softSub?.courses.length, 6);
    assert.equal(modSubs.length, 5);
  });
});
