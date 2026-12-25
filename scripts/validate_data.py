"""Comprehensive validation suite for HUST Helper normalized dataset."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(r"e:\Web_career\porfolioProject\hust-helper")
NORM_DIR = ROOT / "data" / "normalized"
HARVEST_DIR = ROOT / "data" / "harvested"

EXPECTED_SCHOOLS = {"soict", "seee", "sme", "scls", "sem", "smse", "fami", "sep", "fed", "sofl"}
FORBIDDEN_KEYS = {"mssv", "studentid", "fullname", "hoten", "ho_ten", "ho_va_ten"}
STUDENT_ID_RE = re.compile(r"\b20[12][0-9]{5,6}\b")


def check_no_pii_recursive(obj: Any, file_label: str, path: str = "") -> list[str]:
    errs: list[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            kl = str(k).lower()
            if kl in FORBIDDEN_KEYS:
                errs.append(f"Forbidden PII key '{k}' in {file_label}:{path}")
            errs.extend(check_no_pii_recursive(v, file_label, f"{path}.{k}"))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            errs.extend(check_no_pii_recursive(item, file_label, f"{path}[{idx}]"))
    elif isinstance(obj, str) and "scholarships" in file_label:
        if STUDENT_ID_RE.search(obj):
            errs.append(f"Potential student ID leak '{obj}' in {file_label}:{path}")
    return errs


def main() -> int:
    errors: list[str] = []

    # 1. Zero PII scan across all normalized JSON files
    norm_files = sorted(NORM_DIR.rglob("*.json"))
    print(f"[1/4] Scanning {len(norm_files)} normalized JSON files for PII & JSON validity...")
    for jf in norm_files:
        try:
            data = json.loads(jf.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"Invalid JSON {jf}: {exc}")
            continue
        rel = jf.relative_to(NORM_DIR).as_posix()
        errors.extend(check_no_pii_recursive(data, rel))

    # 2. KKHT scholarship integrity
    print("[2/4] Validating KKHT scholarship counts & bounds...")
    ov = json.loads((NORM_DIR / "scholarships" / "kkht_overview.json").read_text(encoding="utf-8"))
    cut20 = json.loads((NORM_DIR / "scholarships" / "kkht_cutoffs_2020.json").read_text(encoding="utf-8"))
    stats = json.loads((NORM_DIR / "scholarships" / "kkht_stats_by_major_cohort.json").read_text(encoding="utf-8"))

    if len(cut20["terms"]["2020.1"]) != 238:
        errors.append(f"2020.1 cutoffs expected 238, got {len(cut20['terms']['2020.1'])}")
    if len(cut20["terms"]["2020.2"]) != 293:
        errors.append(f"2020.2 cutoffs expected 293, got {len(cut20['terms']['2020.2'])}")

    terms_map = {t["term"]: t for t in ov["terms"]}
    if terms_map["2023.2"]["totalAwards"] != 1636:
        errors.append(f"2023.2 expected 1636, got {terms_map['2023.2']['totalAwards']}")
    if terms_map["2025.1"]["totalAwards"] != 1309:
        errors.append(f"2025.1 expected 1309, got {terms_map['2025.1']['totalAwards']}")
    t252 = terms_map.get("2025.2")
    if not t252 or t252.get("totalAwards") != 1888 or t252.get("tierCounts") != {"A": 1343, "B": 456, "C": 89}:
        errors.append(f"2025.2 mismatch: {t252}")
    unavailable_terms = [u["term"] for u in ov.get("unavailableTerms", [])]
    if "2025.2" in unavailable_terms:
        errors.append("2025.2 should not be listed in unavailableTerms")
    if stats.get("totalRecordsAggregated") != 6365:
        errors.append(f"totalRecordsAggregated expected 6365, got {stats.get('totalRecordsAggregated')}")
    kkht_rules = ov.get("kkhtRules") or {}
    for req_field in ("legalBasis", "scholarshipFundRatioOfTuition", "fundAllocation", "selectionOrder", "baseAmountFormula", "minCreditsNote"):
        if not kkht_rules.get(req_field):
            errors.append(f"Missing enriched kkhtRules.{req_field} in kkht_overview.json")
    t26 = terms_map["2026.1"]
    if t26["totalAwards"] != 1532 or t26["tierCounts"] != {"A": 1189, "B": 276, "C": 67}:
        errors.append(f"2026.1 mismatch: {t26}")

    for grp in stats["byMajorAndCohort"] + stats["byMajorAllCohorts"]:
        for tier_key, ts in grp["tiers"].items():
            for gfield in ("minGpa", "p25Gpa", "medianGpa", "avgGpa", "p75Gpa", "maxGpa"):
                val = ts[gfield]
                if not (2.0 <= val <= 4.0):
                    errors.append(f"GPA out of range {val} in {grp['term']} {grp['programCode']} {tier_key}.{gfield}")
            for dfield in ("minDrl", "medianDrl", "avgDrl", "maxDrl"):
                val = ts[dfield]
                if not (50 <= val <= 100):
                    errors.append(f"DRL out of range {val} in {grp['term']} {grp['programCode']} {tier_key}.{dfield}")
            amt_fields = ("minAmountVnd", "medianAmountVnd", "avgAmountVnd", "maxAmountVnd")
            if any(af in ts for af in amt_fields):
                if not all(af in ts and isinstance(ts[af], (int, float)) and ts[af] > 0 for af in amt_fields):
                    errors.append(f"Incomplete/invalid amountVnd stats in {grp['term']} {grp['programCode']} {tier_key}: {ts}")
                elif not (ts["minAmountVnd"] <= ts["medianAmountVnd"] <= ts["maxAmountVnd"]):
                    errors.append(f"Unordered amountVnd stats in {grp['term']} {grp['programCode']} {tier_key}: {ts}")

    # 3. STEM scholarship integrity
    print("[3/4] Validating STEM scholarship & master programs coverage...")
    stem = json.loads((NORM_DIR / "scholarships" / "stem_scholarship.json").read_text(encoding="utf-8"))
    master = json.loads((NORM_DIR / "programs_master.json").read_text(encoding="utf-8"))
    ts_raw = json.loads((HARVEST_DIR / "ts_programs_raw.json").read_text(encoding="utf-8"))

    if stem["totalEligiblePrograms"] != 55:
        errors.append(f"STEM expected 55 programs, got {stem['totalEligiblePrograms']}")

    master_by_code = {p["programCode"]: p for p in master["programs"]}
    for sp in stem["eligiblePrograms"]:
        if sp["programCode"] not in master_by_code:
            errors.append(f"STEM programCode '{sp['programCode']}' missing from programs_master.json")

    # Check all 10 schools covered
    found_schools = set(master["bySchoolCounts"].keys())
    missing_schools = EXPECTED_SCHOOLS - found_schools
    if missing_schools:
        errors.append(f"Missing schools in programs_master.json: {missing_schools}")

    # Check all 68 ts.hust.edu.vn admission codes covered
    ts_codes = {ac for p in ts_raw["programs"] for ac in p.get("admissionCodes", [])}
    missing_ts = ts_codes - set(master_by_code.keys())
    if missing_ts:
        errors.append(f"Missing ts.hust.edu.vn admission codes in programs_master.json: {missing_ts}")

    # 4. Curricula & tuition integrity
    print("[4/4] Validating all individual curricula & tuition specs...")
    completeness_counts: dict[str, int] = {}
    for p in master["programs"]:
        pc = p["programCode"]
        t = p["tuition"]
        if t["yearlyMinVnd"] <= 0 or t["yearlyMaxVnd"] < t["yearlyMinVnd"]:
            errors.append(f"Invalid tuition range for {pc}: {t}")
        cfile = NORM_DIR / "curricula" / p["curriculumFile"]
        if not cfile.exists():
            errors.append(f"Missing curriculum file for {pc}: {cfile}")
            continue
        cdata = json.loads(cfile.read_text(encoding="utf-8"))
        if cdata["courseCount"] == 0:
            errors.append(f"Empty course list for {pc}")
        for c in cdata["courses"]:
            if float(c["credits"] or 0) < 0 or float(c["tchp"] or 0) < 0:
                errors.append(f"Negative credits/tchp in {pc} course {c.get('courseId')}")
        comp = cdata["curriculumCompleteness"]
        completeness_counts[comp] = completeness_counts.get(comp, 0) + 1

        # Computed tuition & knowledgeBlocks checks (all 77 programs)
        comp_tuition = (cdata.get("tuition") or {}).get("computed")
        if not comp_tuition:
            errors.append(f"Missing tuition.computed for {pc}")
        else:
            if float(comp_tuition.get("avgYearVnd") or 0) <= 0:
                errors.append(f"Invalid tuition.computed.avgYearVnd for {pc}: {comp_tuition.get('avgYearVnd')}")
            if float(comp_tuition.get("estimatedRequiredTchp") or 0) <= 0:
                errors.append(f"Invalid tuition.computed.estimatedRequiredTchp for {pc}")
            if not str(comp_tuition.get("formulaText") or "").strip():
                errors.append(f"Empty tuition.computed.formulaText for {pc}")

        kblocks = cdata.get("knowledgeBlocks") or []
        if not kblocks:
            errors.append(f"Empty knowledgeBlocks for {pc}")

        # IT1 ground-truth regression checks (K70 CTĐT)
        if pc == "IT1":
            it1_sems = {c.get("semester") for c in cdata["courses"] if c.get("semester") is not None}
            if it1_sems != {1, 2, 3, 4, 5, 6, 7, 8}:
                errors.append(f"IT1 expected semesters 1..8, got {sorted(it1_sems)}")
            it1_by_id = {c.get("courseId"): c for c in cdata["courses"] if c.get("courseId")}
            ghost_ids = {"SSH1110", "IT1110", "IT3010", "IT4480"} & set(it1_by_id.keys())
            if ghost_ids:
                errors.append(f"IT1 contains obsolete ghost courses: {sorted(ghost_ids)}")
            if (it1_by_id.get("IT4995") or {}).get("tchp") != 15.0:
                errors.append(f"IT1 IT4995 expected tchp=15.0, got {(it1_by_id.get('IT4995') or {}).get('tchp')}")
            if (it1_by_id.get("IT4991") or {}).get("tchp") != 4.0:
                errors.append(f"IT1 IT4991 expected tchp=4.0, got {(it1_by_id.get('IT4991') or {}).get('tchp')}")
            if len(kblocks) < 6:
                errors.append(f"IT1 expected >= 6 knowledgeBlocks, got {len(kblocks)}")

    # 5. Timetable dataset integrity
    print("[5/5] Validating normalized timetable dataset...")
    tt_path = NORM_DIR / "timetable" / "timetable_20262.json"
    tt_index_path = NORM_DIR / "timetable" / "timetable_index.json"
    if not tt_path.exists():
        errors.append(f"Missing timetable dataset: {tt_path}")
    elif not tt_index_path.exists():
        errors.append(f"Missing timetable index: {tt_index_path}")
    else:
        tt = json.loads(tt_path.read_text(encoding="utf-8"))
        tt_meta = tt.get("meta") or {}
        tt_classes = tt.get("classes") or []
        if tt_meta.get("totalClasses") != 9716 or len(tt_classes) != 9716:
            errors.append(
                f"Timetable expected 9716 classes, got meta={tt_meta.get('totalClasses')} actual={len(tt_classes)}"
            )
        if tt_meta.get("totalCourses") != 1966:
            errors.append(
                f"Timetable expected 1966 courses, got {tt_meta.get('totalCourses')}"
            )
        bad_sessions = 0
        for cls in tt_classes:
            for s in cls.get("sessions") or []:
                d = s.get("dayOfWeek")
                sm = s.get("startMinutes")
                em = s.get("endMinutes")
                ws = s.get("weeks") or []
                if (
                    not isinstance(d, int)
                    or not (2 <= d <= 8)
                    or not isinstance(sm, int)
                    or not isinstance(em, int)
                    or not (0 <= sm < em <= 1440)
                    or not ws
                    or any(not isinstance(w, int) or w <= 0 for w in ws)
                ):
                    bad_sessions += 1
                    if bad_sessions <= 5:
                        errors.append(
                            f"Invalid session in class {cls.get('classId')}: {s}"
                        )
        if bad_sessions > 5:
            errors.append(f"Total invalid timetable sessions: {bad_sessions}")

        tt_idx = json.loads(tt_index_path.read_text(encoding="utf-8"))
        if len(tt_idx.get("courses") or []) != 1966:
            errors.append(
                f"Timetable index expected 1966 courses, got {len(tt_idx.get('courses') or [])}"
            )

    print("\n=== VALIDATION SUMMARY ===")
    print(f"Total normalized JSON files : {len(norm_files)}")
    print(f"Total master programs       : {master['totalPrograms']} (ts.hust.edu.vn codes: {len(ts_codes)}/68)")
    print(f"Programs by school          : {master['bySchoolCounts']}")
    print(f"Programs by tier            : {master['byTierCounts']}")
    print(f"Curricula completeness      : {completeness_counts}")
    print(f"STEM eligible programs      : {stem['totalEligiblePrograms']}")
    print(f"KKHT recipient stats total  : {stats['totalRecordsAggregated']} (plus 2020 cutoffs: {len(cut20['terms']['2020.1']) + len(cut20['terms']['2020.2'])})")
    if tt_path.exists():
        print(f"Timetable 2026.2            : {tt_meta.get('totalClasses')} classes / {tt_meta.get('totalCourses')} courses")

    if errors:
        print(f"\nVALIDATION FAILED with {len(errors)} error(s):")
        for e in errors[:20]:
            print("  -", e)
        return 1

    print("\nALL VALIDATIONS PASSED (0 PII leaks, 100% all-majors & scholarship coverage)!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
