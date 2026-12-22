"""Build normalized Government STEM Scholarship & sync KKHT overview JSON."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(r"e:\Web_career\porfolioProject\hust-helper")
POLICIES_PATH = ROOT / "data" / "harvested" / "policies_tuition_and_scholarships.json"
OUT_DIR = ROOT / "data" / "normalized" / "scholarships"

# Canonical mapping from STEM hustCode to schoolCode & canonical programCode
STEM_CODE_TO_SCHOOL_AND_PROG: dict[str, tuple[str, str]] = {
    "IT-TN": ("soict", "IT-TN"),
    "EE-TN": ("seee", "EE2-TN"),
    "ET-TN": ("seee", "ET1-TN"),
    "ME-TN": ("sme", "ME-TN"),
    "ME-CK-TN": ("sme", "ME-CK-TN"),
    "EM-TN": ("sem", "EM-TN"),
    "CH-TN": ("scls", "CH-TN"),
    "ET1": ("seee", "ET1"),
    "ET-E9": ("seee", "ET-E9"),
    "KSCS-TKVM": ("seee", "ET1"),
    "BF1": ("scls", "BF1"),
    "BF-E19": ("scls", "BF-E19"),
    "CH1": ("scls", "CH1"),
    "CH2": ("scls", "CH2"),
    "CH-E11": ("scls", "CH-E11"),
    "CH-E20": ("scls", "CH-E20"),
    "EE1": ("seee", "EE1"),
    "EE2": ("seee", "EE2"),
    "EE-E18": ("seee", "EE-E18"),
    "EE-E8": ("seee", "EE-E8"),
    "EE-EP": ("seee", "EE-EP"),
    "ET2": ("seee", "ET2"),
    "ET-E16": ("seee", "ET-E16"),
    "ET-E4": ("seee", "ET-E4"),
    "ET-E5": ("seee", "ET-E5"),
    "ET-LUH": ("seee", "ET-LUH"),
    "EV1": ("scls", "EV1"),
    "HE1": ("sme", "HE1"),
    "IT1": ("soict", "IT1"),
    "IT2": ("soict", "IT2"),
    "IT-E10": ("soict", "IT-E10"),
    "IT-E15": ("soict", "IT-E15"),
    "IT-E6": ("soict", "IT-E6"),
    "IT-E7": ("soict", "IT-E7"),
    "IT-EP": ("soict", "IT-EP"),
    "ME1": ("sme", "ME1"),
    "ME2": ("sme", "ME2"),
    "ME-E1": ("sme", "ME-E1"),
    "ME-GU": ("sme", "ME-GU"),
    "ME-LUH": ("sme", "ME-LUH"),
    "ME-NUT": ("sme", "ME-NUT"),
    "MI1": ("fami", "MI1"),
    "MI-E22": ("fami", "MI-E22"),
    "MS1": ("smse", "MS1"),
    "MS2": ("smse", "MS2"),
    "MS5": ("smse", "MS5"),
    "MS-E3": ("smse", "MS-E3"),
    "PH1": ("sep", "PH1"),
    "PH2": ("sep", "PH2"),
    "PH3": ("sep", "PH3"),
    "TE1": ("sme", "TE1"),
    "TE2": ("sme", "TE2"),
    "TE3": ("sme", "TE3"),
    "TE-E2": ("sme", "TE-E2"),
    "TE-EP": ("sme", "TE-EP"),
}

SCHOOL_NAMES = {
    "soict": "Trường Công nghệ Thông tin và Truyền thông",
    "seee": "Trường Điện – Điện tử",
    "sme": "Trường Cơ khí",
    "scls": "Trường Hóa và Khoa học Sự sống",
    "sem": "Trường Kinh tế",
    "smse": "Trường Vật liệu",
    "fami": "Khoa Toán – Tin",
    "sep": "Khoa Vật lý Kỹ thuật",
    "fed": "Khoa Khoa học và Công nghệ Giáo dục",
    "sofl": "Khoa Ngoại ngữ",
}


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pol = json.loads(POLICIES_PATH.read_text(encoding="utf-8"))
    stem = pol["stemScholarship"]
    kkht = pol["kkhtScholarship"]

    eligible_out: list[dict[str, Any]] = []
    for item in stem["eligibleMajorGroupsAndCodes"]["hustPrograms"]:
        hcode = item["hustCode"]
        sc, pc = STEM_CODE_TO_SCHOOL_AND_PROG[hcode]
        is_integrated_talent = item["group"] == "talent"
        months = 12 if is_integrated_talent else 10
        monthly = int(item["stipendMonthlyVnd"])
        eligible_out.append({
            "hustStemCode": hcode,
            "programCode": pc,
            "schoolCode": sc,
            "schoolName": SCHOOL_NAMES[sc],
            "moet7DigitCode": item["moet7DigitCode"],
            "programName": item["programName"],
            "group": item["group"],
            "programLevel": "specialized_engineer" if hcode == "KSCS-TKVM" else "undergraduate",
            "stipendMonthlyVnd": monthly,
            "monthsPerYearNote": "12 tháng/năm (tích hợp CN-ThS, tối đa 3 năm ĐH + 2 năm ThS)" if is_integrated_talent else "10 tháng/năm học",
            "annualStipendVnd": monthly * months,
        })

    stem_payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "legalBasis": stem["legalBasis"],
        "entryCriteria": stem["entryCriteria"],
        "monthlyStipendsVnd": stem["monthlyStipendsVnd"],
        "maintenanceRules": stem["maintenanceRules"],
        "dualEligibilityWithKkht": stem["dualEligibilityWithKkht"],
        "totalEligiblePrograms": len(eligible_out),
        "eligiblePrograms": eligible_out,
        "moetDecision2778Summary": stem["eligibleMajorGroupsAndCodes"]["moetDecision2778Summary"],
    }
    (OUT_DIR / "stem_scholarship.json").write_text(
        json.dumps(stem_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Sync kkht_overview.json generalConditions with verified 8% fund rule
    overview_path = OUT_DIR / "kkht_overview.json"
    if overview_path.exists():
        ov = json.loads(overview_path.read_text(encoding="utf-8"))
        ov["kkhtRules"]["legalBasis"] = kkht["generalConditions"]["legalBasis"]
        ov["kkhtRules"]["scholarshipFundRatioOfTuition"] = kkht["generalConditions"]["scholarshipFundRatioOfTuition"]
        ov["kkhtRules"]["fundAllocation"] = kkht["generalConditions"]["fundAllocation"]
        ov["kkhtRules"]["selectionOrder"] = kkht["generalConditions"]["selectionOrder"]
        ov["kkhtRules"]["baseAmountFormula"] = kkht["generalConditions"]["baseAmountFormula"]
        ov["kkhtRules"]["minCreditsNote"] = kkht["generalConditions"]["minCreditsNote"]
        overview_path.write_text(json.dumps(ov, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"Wrote {len(eligible_out)} STEM programs to {OUT_DIR / 'stem_scholarship.json'}")


if __name__ == "__main__":
    main()
