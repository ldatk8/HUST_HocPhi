import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  analyzeCourseClassStructure,
  buildCustomTimetableClass,
  detectScheduleConflicts,
  exportTimetableToIcs,
  extractCoursesFromRoadmapStorage,
  filterAvailableClassesForCourse,
  groupCandidateClassesBySlot,
  formatMinutesToClock,
  formatWeeksCompact,
  generateAutoSchedules,
  getRequiredComponentsStatus,
  hustPeriodToTimeRange,
  parseBulkCourseCodes,
  parseTimeRangeToMinutes,
  parseTimetableCsvText,
  parseWeeksString,
  suggestProgramGroupForTier,
  wouldClassConflict,
} from "@/lib/calculators/timetable";
import type { ProgramCurriculum, TimetableClass, TimetableDataset } from "@/types/hust";

function makeClass(overrides: Partial<TimetableClass> & { classId: string; courseId: string }): TimetableClass {
  return {
    companionClassId: null,
    courseNameVi: overrides.courseId,
    courseNameEn: "",
    creditInfo: "3(3-1-0-6)",
    note: "",
    schoolAbbr: "TCNTT",
    classType: "LT+BT",
    requiresLab: false,
    registeredCount: 10,
    maxCapacity: 60,
    status: "Đăng ký",
    openBatch: "AB",
    programGroup: "CT CHUẨN",
    teachingType: "",
    warningNote: "",
    sessions: [],
    ...overrides,
  };
}

describe("Timetable time & week parsers", () => {
  it("parses HHMM-HHMM and HH:MM-HH:MM time ranges accurately", () => {
    assert.deepEqual(parseTimeRangeToMinutes("0645-0910"), {
      startMinutes: 405,
      endMinutes: 550,
    });
    assert.deepEqual(parseTimeRangeToMinutes("12:30 - 14:55"), {
      startMinutes: 750,
      endMinutes: 895,
    });
    assert.equal(parseTimeRangeToMinutes("NULL"), null);
    assert.equal(parseTimeRangeToMinutes("1455-1230"), null);
    assert.equal(formatMinutesToClock(405), "06:45");
    assert.equal(formatMinutesToClock(895), "14:55");
  });

  it("maps standard HUST morning/afternoon periods 1..6 to exact clock times", () => {
    assert.deepEqual(hustPeriodToTimeRange("Sáng", 1, 3), {
      timeRange: "0645-0910",
      startMinutes: 405,
      endMinutes: 550,
    });
    assert.deepEqual(hustPeriodToTimeRange("Sáng", 4, 6), {
      timeRange: "0920-1145",
      startMinutes: 560,
      endMinutes: 705,
    });
    assert.deepEqual(hustPeriodToTimeRange("Chiều", 1, 3), {
      timeRange: "1230-1455",
      startMinutes: 750,
      endMinutes: 895,
    });
    assert.deepEqual(hustPeriodToTimeRange("Chiều", 4, 6), {
      timeRange: "1505-1730",
      startMinutes: 905,
      endMinutes: 1050,
    });
  });

  it("parses HUST week strings including trailing commas and ranges", () => {
    assert.deepEqual(parseWeeksString("25,27,29,30,32,33,35,36,38,39,"), [
      25, 27, 29, 30, 32, 33, 35, 36, 38, 39,
    ]);
    assert.deepEqual(parseWeeksString("22,25-27,31-33"), [22, 25, 26, 27, 31, 32, 33]);
    assert.deepEqual(parseWeeksString("NULL"), []);
    assert.equal(formatWeeksCompact([22, 25, 26, 27, 31, 32, 33]), "22,25-27,31-33");
  });
});

describe("Week-aware conflict detection", () => {
  it("reports NO conflict for alternating LT/BT weeks at the same slot (IT3011 177678 + 177679)", () => {
    const lt = makeClass({
      classId: "177678",
      courseId: "IT3011",
      classType: "LT",
      sessions: [
        {
          sessionNo: 1,
          dayOfWeek: 2,
          timeRange: "1230-1455",
          startMinutes: 750,
          endMinutes: 895,
          shift: "Chiều",
          startPeriod: 1,
          endPeriod: 3,
          weeksRaw: "25,27,29,30,32,33,35,36,38,39",
          weeks: [25, 27, 29, 30, 32, 33, 35, 36, 38, 39],
          room: "GĐ-B1",
        },
      ],
    });
    const bt = makeClass({
      classId: "177679",
      companionClassId: "177678",
      courseId: "IT3011",
      classType: "BT",
      sessions: [
        {
          sessionNo: 1,
          dayOfWeek: 2,
          timeRange: "1230-1455",
          startMinutes: 750,
          endMinutes: 895,
          shift: "Chiều",
          startPeriod: 1,
          endPeriod: 3,
          weeksRaw: "26,28,31,34,37",
          weeks: [26, 28, 31, 34, 37],
          room: "D3-405",
        },
      ],
    });

    assert.equal(detectScheduleConflicts([lt, bt]).length, 0);
    assert.equal(wouldClassConflict(bt, [lt]).length, 0);
  });

  it("detects overlap when time intersects by 15 minutes on a single shared week (week 31)", () => {
    const clsA = makeClass({
      classId: "100001",
      courseId: "MI1114",
      sessions: [
        {
          sessionNo: 1,
          dayOfWeek: 4,
          timeRange: "0900-1015",
          startMinutes: 540,
          endMinutes: 615,
          shift: "Sáng",
          startPeriod: null,
          endPeriod: null,
          weeksRaw: "29,31,33",
          weeks: [29, 31, 33],
          room: "D9-101",
        },
      ],
    });
    const clsB = makeClass({
      classId: "100002",
      courseId: "PH1110",
      sessions: [
        {
          sessionNo: 1,
          dayOfWeek: 4,
          timeRange: "1000-1145",
          startMinutes: 600,
          endMinutes: 705,
          shift: "Sáng",
          startPeriod: null,
          endPeriod: null,
          weeksRaw: "31,34,37",
          weeks: [31, 34, 37],
          room: "D3-201",
        },
      ],
    });

    const conflicts = detectScheduleConflicts([clsA, clsB]);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].dayOfWeek, 4);
    assert.equal(conflicts[0].overlapTimeLabel, "10:00–10:15");
    assert.deepEqual(conflicts[0].overlapWeeks, [31]);
  });
});

describe("Course class structure & requirement checker", () => {
  it("groups LT parent with companion BT children and flags missing BT / missing TN", () => {
    const lt = makeClass({ classId: "177678", courseId: "IT3011", classType: "LT" });
    const bt1 = makeClass({ classId: "177679", companionClassId: "177678", courseId: "IT3011", classType: "BT" });
    const bt2 = makeClass({ classId: "177680", companionClassId: "177678", courseId: "IT3011", classType: "BT" });

    const st = analyzeCourseClassStructure([lt, bt1, bt2]);
    assert.equal(st.ltParents.length, 1);
    assert.equal(st.childrenByParentId["177678"].length, 2);

    assert.equal(getRequiredComponentsStatus("IT3011", [lt], [lt, bt1, bt2]).status, "missing_bt");
    assert.equal(getRequiredComponentsStatus("IT3011", [bt1], [lt, bt1, bt2]).status, "missing_lt");
    assert.equal(getRequiredComponentsStatus("IT3011", [lt, bt1], [lt, bt1, bt2]).status, "complete");

    const netLt = makeClass({ classId: "178812", courseId: "IT3080", classType: "LT+BT", requiresLab: true });
    const netTn = makeClass({ classId: "774626", courseId: "IT3080", classType: "TN" });
    assert.equal(getRequiredComponentsStatus("IT3080", [netLt], [netLt, netTn]).status, "missing_tn");
    assert.equal(getRequiredComponentsStatus("IT3080", [netLt, netTn], [netLt, netTn]).status, "complete");
  });
});

describe("CSV parser & real normalized dataset smoke checks", () => {
  it("parses quoted HUST CSV rows, multi-session classes, and NULL schedules", () => {
    const sampleCsv = [
      "THỜI KHÓA BIỂU KỲ 20262 - CẬP NHẬT NGÀY 23.12.2026",
      "",
      "Kỳ,Trường_Viện_Khoa,Mã_lớp,Mã_lớp_kèm,Mã_HP,Tên_HP,Tên_HP_Tiếng_Anh,Khối_lượng,Ghi_chú,Buổi_số,Thứ,Thời_gian,BĐ,KT,Kíp,Tuần,Phòng,Cần_TN,SLĐK,SL_Max,Trạng_thái,Loại_lớp,Đợt_mở,Mã_QL,TeachingType,Chú ý",
      '20262,TDDT,178277,178277,AC3120E,Học máy cơ bản,Fundamentals of ML,3(3-1-0-6),"CTTT, ĐTVT-K69S",1,4,1015-1145,5,6,Sáng,"22,25-31",D8-302,NULL,40,65,Đăng ký,LT+BT,AB,ELITECH,,',
      '20262,TDDT,178277,178277,AC3120E,Học máy cơ bản,Fundamentals of ML,3(3-1-0-6),"CTTT, ĐTVT-K69S",2,6,1015-1145,5,6,Sáng,"22,25-31",D8-302,NULL,40,65,Đăng ký,LT+BT,AB,ELITECH,,',
      "20262,TCNTT,199999,199999,IT4995,Đồ án tốt nghiệp,Thesis,6(0-0-12-12),K67,NULL,NULL,NULL,NULL,NULL,,NULL,NULL,NULL,NULL,30,Đăng ký,ĐATN,AB,CT CHUẨN,,",
    ].join("\n");

    const parsed = parseTimetableCsvText(sampleCsv, "test.csv");
    assert.equal(parsed.meta.term, "2026.2");
    assert.equal(parsed.meta.totalClasses, 2);
    const ac = parsed.classes.find((c) => c.classId === "178277");
    assert.ok(ac);
    assert.equal(ac.sessions.length, 2);
    assert.equal(ac.note, "CTTT, ĐTVT-K69S");
    assert.equal(ac.companionClassId, null);
    const thesis = parsed.classes.find((c) => c.classId === "199999");
    assert.ok(thesis);
    assert.equal(thesis.sessions.length, 0);
  });

  it("loads the real normalized timetable_20262.json without errors", () => {
    const filePath = path.resolve(process.cwd(), "..", "data", "normalized", "timetable", "timetable_20262.json");
    const dataset = JSON.parse(fs.readFileSync(filePath, "utf-8")) as TimetableDataset;
    assert.equal(dataset.meta.totalClasses, 9716);
    assert.equal(dataset.meta.totalCourses, 1966);
    const c177678 = dataset.classes.find((c) => c.classId === "177678");
    const c177679 = dataset.classes.find((c) => c.classId === "177679");
    assert.ok(c177678 && c177679);
    assert.equal(c177679.companionClassId, "177678");
    assert.equal(detectScheduleConflicts([c177678, c177679]).length, 0);
  });
});

describe("Roadmap extraction, auto-scheduler, custom class, bulk paste & ICS export", () => {
  it("extracts courses honoring localStorage overrides, ignored status=3, and learning_now status=1", () => {
    const curriculum = {
      programCode: "IT1",
      nameVi: "Khoa học máy tính",
      nameEn: "Computer Science",
      schoolCode: "soict",
      schoolName: "SoICT",
      programTier: "standard",
      language: "Tiếng Việt",
      durationYears: 4,
      totalCredits: 132,
      curriculumCompleteness: "full_semester_plan",
      overviewText: "",
      curriculumSummaryText: "",
      tuition: {} as ProgramCurriculum["tuition"],
      stemEligibility: { eligible: true, hustStemCode: null, group: null, stipendMonthlyVnd: 0, annualStipendVnd: 0 },
      courseCount: 3,
      listedCoursesTotalCredits: 9,
      listedCoursesTotalTchp: 10,
      courses: [
        { courseId: "IT3011", nameVi: "CTDL", nameEn: "", credits: 2, creditInfo: "2(2-1-0-4)", tchp: 3, unitPriceVnd: 0, estimatedTuitionVnd: 0, tchpRule: "", examWeight: 0.7, semester: 3, block: "Cơ sở", mandatory: true, outlineUrl: "", matchedBy: "" },
        { courseId: "IT3080", nameVi: "MMT", nameEn: "", credits: 3, creditInfo: "3(3-0-1-6)", tchp: 4.5, unitPriceVnd: 0, estimatedTuitionVnd: 0, tchpRule: "", examWeight: 0.7, semester: 4, block: "Cơ sở", mandatory: true, outlineUrl: "", matchedBy: "" },
        { courseId: "MI1114", nameVi: "GT1", nameEn: "", credits: 4, creditInfo: "4(3-2-0-8)", tchp: 5, unitPriceVnd: 0, estimatedTuitionVnd: 0, tchpRule: "", examWeight: 0.7, semester: 4, block: "Đại cương", mandatory: true, outlineUrl: "", matchedBy: "" },
      ],
      coursesBySemester: {},
      sourceUrls: [],
    } satisfies ProgramCurriculum;

    const userData = {
      IT3011: { semester: "Học kỳ 4", status: 1 as const },
      MI1114: { status: 3 as const },
    };

    const sem4 = extractCoursesFromRoadmapStorage(curriculum, userData, "Học kỳ 4");
    assert.equal(sem4.source, "local_roadmap");
    assert.deepEqual(
      sem4.courses.map((c) => c.courseId).sort(),
      ["IT3011", "IT3080"]
    );

    const learningNow = extractCoursesFromRoadmapStorage(curriculum, userData, "learning_now");
    assert.deepEqual(
      learningNow.courses.map((c) => c.courseId),
      ["IT3011"]
    );
  });

  it("auto-scheduler finds conflict-free schedules and honors pinnedClassIds", () => {
    const a1 = makeClass({
      classId: "A1",
      courseId: "IT3011",
      sessions: [{ sessionNo: 1, dayOfWeek: 2, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D9-101" }],
    });
    const a2 = makeClass({
      classId: "A2",
      courseId: "IT3011",
      sessions: [{ sessionNo: 1, dayOfWeek: 3, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D9-102" }],
    });
    const b1 = makeClass({
      classId: "B1",
      courseId: "IT3080",
      sessions: [{ sessionNo: 1, dayOfWeek: 2, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D9-201" }],
    });
    const b2 = makeClass({
      classId: "B2",
      courseId: "IT3080",
      sessions: [{ sessionNo: 1, dayOfWeek: 3, timeRange: "0920-1145", startMinutes: 560, endMinutes: 705, shift: "Sáng", startPeriod: 4, endPeriod: 6, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D9-202" }],
    });

    const results = generateAutoSchedules({
      courseIds: ["IT3011", "IT3080"],
      classesByCourse: { IT3011: [a1, a2], IT3080: [b1, b2] },
      pinnedClassIds: ["A2"],
      preferFreeDays: true,
    });

    assert.ok(results.length >= 1);
    assert.ok(results[0].classIds.includes("A2"));
    assert.ok(results[0].classIds.includes("B2"));
    assert.equal(detectScheduleConflicts(results[0].classes).length, 0);
  });

  it("parses bulk pasted codes, builds custom class, suggests tier, and exports valid ICS", () => {
    assert.deepEqual(
      parseBulkCourseCodes("IT3011, it3080\tMI1114\nSSH1131 IT3011"),
      ["IT3011", "IT3080", "MI1114", "SSH1131"]
    );
    assert.equal(suggestProgramGroupForTier("standard"), "CT CHUẨN");
    assert.equal(suggestProgramGroupForTier("elitech"), "ELITECH");

    const custom = buildCustomTimetableClass({
      courseId: "zz9999",
      courseNameVi: "Môn tự thêm",
      credits: 3,
      classId: "999999",
      classType: "LT+BT",
      room: "D9-999",
      sessions: [
        { dayOfWeek: 2, startMinutes: 405, endMinutes: 550, weeksRaw: "25-26" },
      ],
    });
    assert.equal(custom.courseId, "ZZ9999");
    assert.equal(custom.isCustom, true);
    assert.deepEqual(custom.sessions[0].weeks, [25, 26]);

    const ics = exportTimetableToIcs([custom], "2027-02-15", 25);
    assert.ok(ics.includes("BEGIN:VCALENDAR"));
    assert.ok(ics.includes("BEGIN:VEVENT"));
    assert.ok(ics.includes("ZZ9999"));
    assert.ok(ics.includes("END:VCALENDAR"));
  });
});


describe("On-calendar candidate filtering & slot grouping (Step 3)", () => {
  it("guides LT -> companion BT phase and hides conflicting/full/other-program classes", () => {
    const otherSelected = makeClass({
      classId: "900001",
      courseId: "IT3011",
      sessions: [
        { sessionNo: 1, dayOfWeek: 2, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D9-101" },
      ],
    });
    const ltConflict = makeClass({
      classId: "100001",
      courseId: "MI1111",
      classType: "LT",
      programGroup: "CT CHUẨN",
      sessions: [
        { sessionNo: 1, dayOfWeek: 2, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D3-201" },
      ],
    });
    const ltGood = makeClass({
      classId: "100002",
      courseId: "MI1111",
      classType: "LT",
      programGroup: "CT CHUẨN",
      sessions: [
        { sessionNo: 1, dayOfWeek: 3, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D3-202" },
      ],
    });
    const ltElitech = makeClass({
      classId: "100003",
      courseId: "MI1111",
      classType: "LT",
      programGroup: "ELITECH",
      sessions: [
        { sessionNo: 1, dayOfWeek: 4, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D3-203" },
      ],
    });
    const btOfGood = makeClass({
      classId: "100020",
      companionClassId: "100002",
      courseId: "MI1111",
      classType: "BT",
      programGroup: "CT CHUẨN",
      sessions: [
        { sessionNo: 1, dayOfWeek: 5, timeRange: "1230-1400", startMinutes: 750, endMinutes: 840, shift: "Chiều", startPeriod: 1, endPeriod: 2, weeksRaw: "25-30", weeks: [25, 26, 27, 28, 29, 30], room: "D3-305" },
      ],
    });

    const allMi = [ltConflict, ltGood, ltElitech, btOfGood];

    // Phase 1: nothing selected for MI1111 -> surfaces only non-conflicting CT CHUẨN LT classes
    const phase1 = filterAvailableClassesForCourse("MI1111", allMi, [otherSelected], {
      programGroupFilter: "CT CHUẨN",
      hideFullOrClosed: true,
      hideConflicts: true,
    });
    assert.equal(phase1.activeComponentPhase, "lecture");
    assert.deepEqual(phase1.candidateClasses.map((c) => c.classId), ["100002"]);
    assert.equal(phase1.stats.hiddenByProgram, 1);
    assert.equal(phase1.stats.hiddenByConflict, 1);

    // Phase 2: user picked ltGood -> auto-switches to bt_for_parent surfacing only btOfGood!
    const phase2 = filterAvailableClassesForCourse("MI1111", allMi, [otherSelected, ltGood], {
      programGroupFilter: "CT CHUẨN",
      hideFullOrClosed: true,
      hideConflicts: true,
    });
    assert.equal(phase2.activeComponentPhase, "bt_for_parent");
    assert.equal(phase2.activeParentId, "100002");
    assert.deepEqual(phase2.candidateClasses.map((c) => c.classId), ["100020"]);
  });

  it("groups parallel rooms sharing exact same time slot into one CandidateTimeSlot", () => {
    const c1 = makeClass({
      classId: "200001",
      courseId: "SSH1111",
      sessions: [
        { sessionNo: 1, dayOfWeek: 2, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-32", weeks: [25, 26, 27, 28, 29, 30, 31, 32], room: "D3-101" },
      ],
    });
    const c2 = makeClass({
      classId: "200002",
      courseId: "SSH1111",
      sessions: [
        { sessionNo: 1, dayOfWeek: 2, timeRange: "0645-0910", startMinutes: 405, endMinutes: 550, shift: "Sáng", startPeriod: 1, endPeriod: 3, weeksRaw: "25-32", weeks: [25, 26, 27, 28, 29, 30, 31, 32], room: "D3-102" },
      ],
    });
    const c3 = makeClass({
      classId: "200003",
      courseId: "SSH1111",
      sessions: [
        { sessionNo: 1, dayOfWeek: 4, timeRange: "1230-1455", startMinutes: 750, endMinutes: 895, shift: "Chiều", startPeriod: 1, endPeriod: 3, weeksRaw: "25-32", weeks: [25, 26, 27, 28, 29, 30, 31, 32], room: "D9-401" },
      ],
    });

    const slots = groupCandidateClassesBySlot([c1, c2, c3], "all");
    assert.equal(slots.length, 2);
    assert.equal(slots[0].dayOfWeek, 2);
    assert.equal(slots[0].classes.length, 2);
    assert.equal(slots[1].dayOfWeek, 4);
    assert.equal(slots[1].classes.length, 1);
  });
});
