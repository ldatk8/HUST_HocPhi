"""Parse all 5 HUST KKHT scholarship PDFs into strictly anonymized statistics JSONs."""

from __future__ import annotations

import json
import re
import statistics
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import fitz
import openpyxl

ROOT = Path(r"e:\Web_career\porfolioProject\hust-helper")
HB_DIR = ROOT / "data" / "hoc-bong-kkht"
MAPPING_PATH = ROOT / "scripts" / "mappings" / "class_to_major.json"
OUT_DIR = ROOT / "data" / "normalized" / "scholarships"

FORBIDDEN_PII_KEYS = {"mssv", "studentid", "fullname", "hoten", "ho_ten", "ho_va_ten"}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "").strip().lower()
    return " ".join(s.split())


def load_mapping() -> dict[tuple[str, str], dict[str, Any]]:
    raw = json.loads(MAPPING_PATH.read_text(encoding="utf-8"))
    lookup: dict[tuple[str, str], dict[str, Any]] = {}
    for m in raw["mappings"]:
        lookup[(norm(m["schoolRaw"]), norm(m["labelRaw"]))] = m
    return lookup


def quantile(sorted_vals: list[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return round(sorted_vals[0], 2)
    pos = (len(sorted_vals) - 1) * q
    lo = int(pos)
    hi = min(lo + 1, len(sorted_vals) - 1)
    frac = pos - lo
    return round(sorted_vals[lo] * (1 - frac) + sorted_vals[hi] * frac, 2)


def compute_tier_stats(records: list[tuple[float, int, int | None]]) -> dict[str, Any]:
    """Compute anonymized stats from list of (gpa, drl, optional amountVnd)."""
    gpas = sorted(r[0] for r in records)
    drls = sorted(r[1] for r in records)
    stats: dict[str, Any] = {
        "count": len(records),
        "minGpa": round(gpas[0], 2),
        "p25Gpa": quantile(gpas, 0.25),
        "medianGpa": round(statistics.median(gpas), 2),
        "avgGpa": round(sum(gpas) / len(gpas), 2),
        "p75Gpa": quantile(gpas, 0.75),
        "maxGpa": round(gpas[-1], 2),
        "minDrl": int(drls[0]),
        "medianDrl": round(statistics.median(drls), 1),
        "avgDrl": round(sum(drls) / len(drls), 1),
        "maxDrl": int(drls[-1]),
    }
    amounts = sorted(r[2] for r in records if r[2] is not None)
    if amounts:
        stats["minAmountVnd"] = int(round(amounts[0]))
        stats["medianAmountVnd"] = int(round(statistics.median(amounts)))
        stats["avgAmountVnd"] = int(round(sum(amounts) / len(amounts)))
        stats["maxAmountVnd"] = int(round(amounts[-1]))
    return stats


def compute_gpa_histogram(gpas: list[float]) -> list[dict[str, Any]]:
    buckets = [
        ("2.50 - 2.99", 2.50, 3.00),
        ("3.00 - 3.19", 3.00, 3.20),
        ("3.20 - 3.39", 3.20, 3.40),
        ("3.40 - 3.59", 3.40, 3.60),
        ("3.60 - 3.79", 3.60, 3.80),
        ("3.80 - 3.94", 3.80, 3.95),
        ("3.95 - 4.00", 3.95, 4.01),
    ]
    out = []
    for label, lo, hi in buckets:
        cnt = sum(1 for g in gpas if lo <= g < hi)
        out.append({"range": label, "min": lo, "max": round(min(hi, 4.0), 2), "count": cnt})
    return out


def parse_2020_cutoffs(lookup: dict[tuple[str, str], dict[str, Any]]) -> dict[str, Any]:
    results: dict[str, list[dict[str, Any]]] = {"2020.1": [], "2020.2": []}

    # 2020.1
    doc1 = fitz.open(HB_DIR / "2020-2021_HK1_Diem_chuan_HB_HK2020_1.pdf")
    txt1 = "\n".join(p.get_text("text", sort=True) for p in doc1)
    pat1 = re.compile(r"^\s*(\d{1,3})\s+(\d{2})\s+(.+?)\s+([ABC])\s+(3\.60|3\.20|2\.50)\s+(90|80|65)\s+(\d\.\d{2})\s*$", re.M)
    for _, cohort_num, major_raw, tier, min_gpa, min_drl, cutoff in pat1.findall(txt1):
        m = lookup[("", norm(major_raw))]
        results["2020.1"].append({
            "term": "2020.1",
            "cohort": f"K{cohort_num}",
            "schoolCode": m["schoolCode"],
            "schoolName": m["schoolName"],
            "programCode": m["programCode"],
            "majorGroupCode": m["majorGroupCode"],
            "majorDisplayName": m["majorDisplayName"],
            "rawMajorName": major_raw.strip(),
            "tier": tier,
            "minGpaRule": float(min_gpa),
            "minDrlRule": int(min_drl),
            "cutoffScore": float(cutoff),
        })

    # 2020.2
    doc2 = fitz.open(HB_DIR / "2020-2021_HK2_Diem_chuan_HB_HK2020_2_ABC.pdf")
    txt2 = "\n".join(p.get_text("text", sort=True) for p in doc2)
    pat2 = re.compile(r"^\s*(\d{1,3})\s+(\d{2})\s+(.+?)\s+([ABC])\s+>=(3\.6|3\.2|2\.5)\s+>=(90|80|65)\s+(\d\.\d{2})\s*$", re.M)
    for _, cohort_num, major_raw, tier, min_gpa, min_drl, cutoff in pat2.findall(txt2):
        m = lookup[("", norm(major_raw))]
        results["2020.2"].append({
            "term": "2020.2",
            "cohort": f"K{cohort_num}",
            "schoolCode": m["schoolCode"],
            "schoolName": m["schoolName"],
            "programCode": m["programCode"],
            "majorGroupCode": m["majorGroupCode"],
            "majorDisplayName": m["majorDisplayName"],
            "rawMajorName": major_raw.strip(),
            "tier": tier,
            "minGpaRule": float(min_gpa),
            "minDrlRule": int(min_drl),
            "cutoffScore": float(cutoff),
        })

    assert len(results["2020.1"]) == 238, f"Expected 238 in 2020.1, got {len(results['2020.1'])}"
    assert len(results["2020.2"]) == 293, f"Expected 293 in 2020.2, got {len(results['2020.2'])}"
    return results


def parse_recipient_lists(lookup: dict[tuple[str, str], dict[str, Any]]) -> list[dict[str, Any]]:
    """Parse 2023.2, 2025.1, 2026.1 and immediately discard all PII (MSSV, Name)."""
    anon_records: list[dict[str, Any]] = []

    # 1. 2023.2 (1636)
    doc3 = fitz.open(HB_DIR / "2023-2024_HK2_DS_SV_duoc_HB_KKHT_2023_2.pdf")
    txt3 = "\n".join(p.get_text("text", sort=True) for p in doc3)
    pat3 = re.compile(r"^\s*(\d{1,4})\s+(\d{8,9})\s+(\d{2})\s+(.+?)\s+(\d(?:\.\d{1,2})?)\s+(\d{2,3})\s+([ABC])\s*$", re.M)
    cnt3 = 0
    for _, mssv, cohort_num, major_raw, gpa_s, drl_s, tier in pat3.findall(txt3):
        if len(mssv) < 8:
            continue
        m = lookup[("", norm(major_raw))]
        gpa = float(gpa_s)
        drl = int(drl_s)
        assert 2.0 <= gpa <= 4.0 and 50 <= drl <= 100
        anon_records.append({
            "term": "2023.2",
            "cohort": f"K{cohort_num}",
            "schoolCode": m["schoolCode"],
            "schoolName": m["schoolName"],
            "programCode": m["programCode"],
            "majorGroupCode": m["majorGroupCode"],
            "majorDisplayName": m["majorDisplayName"],
            "programTier": m["programTier"],
            "tier": tier,
            "gpa": gpa,
            "drl": drl,
        })
        cnt3 += 1
    assert cnt3 == 1636, f"Expected 1636 in 2023.2, got {cnt3}"

    # 2. 2025.1 (1309): TT | MSSV | HoTen | Khoa | Lop | Truong/Khoa | GPA | RL | Loai
    doc4 = fitz.open(HB_DIR / "2025-2026_HK1_Danh_sach_cap_HBKKHT_2025_1_Dang_web.pdf")
    cnt4 = 0
    for p in doc4:
        for t in p.find_tables().tables:
            for row in t.extract():
                if not (row and row[0] and str(row[0]).strip().isdigit() and len(row) >= 9):
                    continue
                mssv = str(row[1] or "").strip()
                if not (len(mssv) >= 8 and mssv.isdigit()):
                    continue
                cohort_num = str(row[3] or "").strip()
                cls = re.sub(r"\s+", " ", str(row[4] or "")).strip()
                sch = re.sub(r"\s+", " ", str(row[5] or "")).strip()
                cls_stem = re.sub(r"\s*\d{0,2}\s*-\s*K\d{2}\b.*$", "", cls, flags=re.I).strip()
                gpa = float(str(row[6]).strip())
                drl = int(str(row[7]).strip())
                tier = str(row[8]).strip()
                assert 2.0 <= gpa <= 4.0 and 50 <= drl <= 100 and tier in ("A", "B", "C")
                m = lookup[(norm(sch), norm(cls_stem))]
                anon_records.append({
                    "term": "2025.1",
                    "cohort": f"K{cohort_num}",
                    "schoolCode": m["schoolCode"],
                    "schoolName": m["schoolName"],
                    "programCode": m["programCode"],
                    "majorGroupCode": m["majorGroupCode"],
                    "majorDisplayName": m["majorDisplayName"],
                    "programTier": m["programTier"],
                    "tier": tier,
                    "gpa": gpa,
                    "drl": drl,
                })
                cnt4 += 1
    assert cnt4 == 1309, f"Expected 1309 in 2025.1, got {cnt4}"

    # 3. 2026.1 (1532): TT | MSSV | HoTen | Lop | Khoa | Truong/Khoa | RL | GPA | Loai
    doc5 = fitz.open(HB_DIR / "2026-2027_HK1_ds-cap-kkht-hoc-ky-20261.pdf")
    cnt5 = 0
    for p in doc5:
        for t in p.find_tables().tables:
            for row in t.extract():
                if not (row and row[0] and str(row[0]).strip().isdigit() and len(row) >= 9):
                    continue
                mssv = str(row[1] or "").strip()
                if not (len(mssv) >= 8 and mssv.isdigit()):
                    continue
                cls = re.sub(r"\s+", " ", str(row[3] or "")).strip()
                cohort_num = str(row[4] or "").strip()
                sch = re.sub(r"\s+", " ", str(row[5] or "")).strip()
                cls_stem = re.sub(r"\s*\d{0,2}\s*-\s*K\d{2}\b.*$", "", cls, flags=re.I).strip()
                drl = int(str(row[6]).strip())
                gpa = float(str(row[7]).strip())
                tier = str(row[8]).strip()
                assert 2.0 <= gpa <= 4.0 and 50 <= drl <= 100 and tier in ("A", "B", "C")
                m = lookup[(norm(sch), norm(cls_stem))]
                anon_records.append({
                    "term": "2026.1",
                    "cohort": f"K{cohort_num}",
                    "schoolCode": m["schoolCode"],
                    "schoolName": m["schoolName"],
                    "programCode": m["programCode"],
                    "majorGroupCode": m["majorGroupCode"],
                    "majorDisplayName": m["majorDisplayName"],
                    "programTier": m["programTier"],
                    "tier": tier,
                    "gpa": gpa,
                    "drl": drl,
                })
                cnt5 += 1
    assert cnt5 == 1532, f"Expected 1532 in 2026.1, got {cnt5}"

    return anon_records


def parse_2025_2_xlsx(lookup: dict[tuple[str, str], dict[str, Any]]) -> list[dict[str, Any]]:
    """Parse 2025-2026.2.xlsx (HK II 2025-2026) and immediately discard all PII."""
    skip_lines = {
        "TT MSSV Họ và tên Lớp Khóa Ngành học",
        "Điểm",
        "RL GPA Mức",
        "HB",
        "Học bổng",
        "DANH SÁCH SINH VIÊN ĐƯỢC HỌC BỔNG HỌC KỲ II NĂM HỌC 2025-2026",
        "(Danh sách này gồm có 1.888 sinh viên)",
    }

    # Build longest-first class stem lookup from entries with non-empty schoolRaw
    class_entries: dict[str, dict[str, Any]] = {}
    for (school_raw_norm, label_raw_norm), mapping in lookup.items():
        if school_raw_norm:
            class_entries[label_raw_norm] = mapping
    known_stems = sorted(class_entries.keys(), key=len, reverse=True)

    wb = openpyxl.load_workbook(HB_DIR / "2025-2026.2.xlsx", data_only=True)
    ws = wb[wb.sheetnames[0]]
    raw_lines = [str(r[0] or "").strip() for r in ws.iter_rows(values_only=True)]

    records: list[list[str]] = []
    buf: list[str] = []
    expected_tt = 1
    start_re = re.compile(r"^(\d{1,4})\s+(20\d{6,7})(?:\s+(.*))?$")

    for line in raw_lines:
        if not line or line in skip_lines:
            continue
        m_start = start_re.match(line)
        if m_start and int(m_start.group(1)) == expected_tt:
            if buf:
                records.append(buf)
            buf = [line]
            expected_tt += 1
        elif buf:
            buf.append(line)
    if buf:
        records.append(buf)

    assert len(records) == 1888, f"Expected 1888 grouped records in 2025.2, got {len(records)}"

    rec_re = re.compile(
        r"^(\d{1,4})\s+(20\d{6,7})\s+(.+?)\s+(\d{2,3})\s+(\d(?:\.\d{1,2})?)\s+([ABC])\s+([\d,]+)\s*$"
    )
    cohort_re = re.compile(r"-K(\d{2})\s+(\d{2})\s+(.+)$")

    anon_records: list[dict[str, Any]] = []
    tier_counter: Counter[str] = Counter()

    for lines in records:
        joined = " ".join(lines)
        joined = re.sub(r"\bl\s+ượng\b", "lượng", joined, flags=re.I)
        joined = re.sub(r"\btr\s+ường\b", "trường", joined, flags=re.I)
        m = rec_re.match(joined)
        assert m is not None, f"Failed to parse 2025.2 record: {lines[0][:20]}"
        _, _mssv_discard, mid, drl_s, gpa_s, tier, amt_s = m.groups()
        km = cohort_re.search(mid)
        assert km is not None, f"Missing cohort anchor in 2025.2 record: {lines[0][:20]}"
        cohort_cls, cohort_col, _major_raw = km.groups()
        assert cohort_cls == cohort_col, f"Cohort mismatch cls={cohort_cls} col={cohort_col}"

        before_k = mid[:km.start()].strip()
        before_k_no_num = re.sub(r"\s+\d{1,2}$", "", before_k).strip()
        before_norm = norm(before_k_no_num)
        matched_stem = None
        for stem in known_stems:
            if before_norm == stem or before_norm.endswith(" " + stem):
                matched_stem = stem
                break
        assert matched_stem is not None, f"Unmapped class stem in 2025.2: '{before_k_no_num[-40:]}'"

        mapping = class_entries[matched_stem]
        gpa = float(gpa_s)
        drl = int(drl_s)
        amount_vnd = int(amt_s.replace(",", ""))
        assert 2.0 <= gpa <= 4.0 and 50 <= drl <= 100 and tier in ("A", "B", "C") and amount_vnd > 0

        # Discard MSSV and student name; only append anonymized fields
        anon_records.append({
            "term": "2025.2",
            "cohort": f"K{cohort_col}",
            "schoolCode": mapping["schoolCode"],
            "schoolName": mapping["schoolName"],
            "programCode": mapping["programCode"],
            "majorGroupCode": mapping["majorGroupCode"],
            "majorDisplayName": mapping["majorDisplayName"],
            "programTier": mapping["programTier"],
            "tier": tier,
            "gpa": gpa,
            "drl": drl,
            "amountVnd": amount_vnd,
        })
        tier_counter[tier] += 1

    assert len(anon_records) == 1888, f"Expected 1888 in 2025.2, got {len(anon_records)}"
    assert dict(tier_counter) == {"A": 1343, "B": 456, "C": 89}, (
        f"Unexpected 2025.2 tier counts: {dict(tier_counter)}"
    )
    return anon_records


def aggregate_stats(records: list[dict[str, Any]], group_keys: tuple[str, ...]) -> list[dict[str, Any]]:
    groups: dict[tuple[str, ...], list[dict[str, Any]]] = defaultdict(list)
    for r in records:
        k = tuple(str(r[f]) for f in group_keys)
        groups[k].append(r)

    out: list[dict[str, Any]] = []
    for k in sorted(groups.keys()):
        items = groups[k]
        sample = items[0]
        tiers_dict: dict[str, Any] = {}
        for t in ("A", "B", "C"):
            t_recs = [(x["gpa"], x["drl"], x.get("amountVnd")) for x in items if x["tier"] == t]
            if t_recs:
                tiers_dict[t] = compute_tier_stats(t_recs)

        all_gpas = [x["gpa"] for x in items]
        row_obj: dict[str, Any] = {
            "term": sample["term"],
            "schoolCode": sample["schoolCode"],
            "schoolName": sample["schoolName"],
            "programCode": sample["programCode"],
            "majorGroupCode": sample["majorGroupCode"],
            "majorDisplayName": sample["majorDisplayName"],
            "programTier": sample["programTier"],
            "totalAwards": len(items),
            "tierCounts": {t: sum(1 for x in items if x["tier"] == t) for t in ("A", "B", "C")},
            "tiers": tiers_dict,
            "gpaDistribution": compute_gpa_histogram(all_gpas),
        }
        if "cohort" in group_keys:
            row_obj["cohort"] = sample["cohort"]
        out.append(row_obj)
    return out


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    lookup = load_mapping()
    cutoffs_2020 = parse_2020_cutoffs(lookup)
    anon_records = parse_recipient_lists(lookup)
    anon_records.extend(parse_2025_2_xlsx(lookup))

    by_major_cohort = aggregate_stats(anon_records, ("term", "schoolCode", "programCode", "cohort"))
    by_major_all = aggregate_stats(anon_records, ("term", "schoolCode", "programCode"))

    # Preserve enriched kkhtRules fields from existing overview if present
    overview_path = OUT_DIR / "kkht_overview.json"
    existing_rules: dict[str, Any] = {}
    if overview_path.exists():
        existing_overview = json.loads(overview_path.read_text(encoding="utf-8"))
        existing_rules = dict(existing_overview.get("kkhtRules") or {})

    # Term summaries
    term_summaries = []
    for term_code, label, kind, src_file in [
        ("2026.1", "2026–2027 Kỳ I (2026.1)", "recipient_stats", "hoc-bong-kkht/2026-2027_HK1_ds-cap-kkht-hoc-ky-20261.pdf"),
        ("2025.2", "2025–2026 Kỳ II (2025.2)", "recipient_stats", "hoc-bong-kkht/2025-2026.2.xlsx"),
        ("2025.1", "2025–2026 Kỳ I (2025.1)", "recipient_stats", "hoc-bong-kkht/2025-2026_HK1_Danh_sach_cap_HBKKHT_2025_1_Dang_web.pdf"),
        ("2023.2", "2023–2024 Kỳ II (2023.2)", "recipient_stats", "hoc-bong-kkht/2023-2024_HK2_DS_SV_duoc_HB_KKHT_2023_2.pdf"),
    ]:
        t_recs = [r for r in anon_records if r["term"] == term_code]
        tier_cnts = Counter(r["tier"] for r in t_recs)
        sch_cnts = Counter(r["schoolCode"] for r in t_recs)
        cohorts = sorted({r["cohort"] for r in t_recs})
        term_summaries.append({
            "term": term_code,
            "label": label,
            "dataKind": kind,
            "sourceFile": src_file,
            "totalAwards": len(t_recs),
            "tierCounts": {t: tier_cnts.get(t, 0) for t in ("A", "B", "C")},
            "cohorts": cohorts,
            "bySchoolCounts": dict(sorted(sch_cnts.items())),
        })

    for term_code, label, src_file in [
        ("2020.2", "2020–2021 Kỳ II (2020.2)", "hoc-bong-kkht/2020-2021_HK2_Diem_chuan_HB_HK2020_2_ABC.pdf"),
        ("2020.1", "2020–2021 Kỳ I (2020.1)", "hoc-bong-kkht/2020-2021_HK1_Diem_chuan_HB_HK2020_1.pdf"),
    ]:
        rows = cutoffs_2020[term_code]
        term_summaries.append({
            "term": term_code,
            "label": label,
            "dataKind": "official_cutoff_table",
            "sourceFile": src_file,
            "totalCutoffRows": len(rows),
            "tierCounts": {t: sum(1 for r in rows if r["tier"] == t) for t in ("A", "B", "C")},
            "cohorts": sorted({r["cohort"] for r in rows}),
        })

    kkht_rules: dict[str, Any] = {
        **existing_rules,
        "tiers": [
            {"tier": "A", "label": "Xuất sắc", "minGpa": 3.60, "minDrl": 90, "tuitionMultiplier": 1.5},
            {"tier": "B", "label": "Giỏi", "minGpa": 3.20, "minDrl": 80, "tuitionMultiplier": 1.2},
            {"tier": "C", "label": "Khá", "minGpa": 2.50, "minDrl": 65, "tuitionMultiplier": 1.0},
        ],
        "generalConditions": [
            "Không có học phần bị điểm F trong học kỳ xét học bổng",
            "Đạt khối lượng tín chỉ học tập tối thiểu theo quy chế từng học kỳ",
            "Không bị kỷ luật từ mức khiển trách trở lên trong kỳ xét",
            "Xét cấp từ cao xuống thấp theo quỹ học bổng phân bổ từng Ngành/Khóa",
        ],
        "legalBasis": existing_rules.get(
            "legalBasis",
            "Nghị định 66/2020/NĐ-CP và Quy định xét, cấp học bổng Khuyến khích học tập của Đại học Bách khoa Hà Nội",
        ),
        "scholarshipFundRatioOfTuition": existing_rules.get("scholarshipFundRatioOfTuition", 0.08),
        "fundAllocation": existing_rules.get(
            "fundAllocation",
            "8% tổng nguồn thu học phí của học kỳ làm căn cứ xét cấp, phân bổ theo từng Trường/Khoa, Ngành/Chương trình và Khóa đào tạo.",
        ),
        "selectionOrder": existing_rules.get(
            "selectionOrder",
            "Xét theo từng Khóa - Ngành theo thứ tự ưu tiên từ cao xuống thấp (Loại A -> Loại B -> Loại C; xếp hạng theo GPA học kỳ giảm dần, nếu GPA bằng nhau xét tiếp ĐRL cao hơn) cho đến khi hết quỹ học bổng.",
        ),
        "baseAmountFormula": existing_rules.get(
            "baseAmountFormula",
            "Mức học bổng Loại C (hệ số 1,0) bằng tổng học phí của các học phần có tính điểm GPA trong học kỳ xét học bổng; Loại B = 1,2x; Loại A = 1,5x.",
        ),
        "minCreditsNote": existing_rules.get(
            "minCreditsNote",
            "Đạt định mức tín chỉ tối thiểu trong học kỳ (thường >= 15 tín chỉ ở kỳ lấy điểm xét học bổng trừ HK1 năm nhất hoặc kỳ cuối tốt nghiệp; >= 8 tín chỉ ở kỳ cấp học bổng) và không học quá thời gian thiết kế chuẩn của CTĐT.",
        ),
    }

    overview_payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "privacyNotice": "Dữ liệu chỉ gồm thống kê ẩn danh theo Trường/Ngành/Khóa/Loại học bổng. Không lưu trữ MSSV hay Họ tên cá nhân.",
        "kkhtRules": kkht_rules,
        "terms": term_summaries,
        "unavailableTerms": [
            {"term": "2024.2", "reportedTotal": 1777, "reason": "SharePoint yêu cầu quyền truy cập nội bộ"},
            {"term": "2024.1", "reportedTotal": 1056, "reason": "Link rút gọn không khả dụng công khai"},
            {"term": "2023.1", "reportedTotal": None, "reason": "Không có bài công bố kết quả chính thức trên cổng công khai"},
            {"term": "2022.2", "reportedTotal": 1621, "reason": "SharePoint bật chế độ View-only"},
            {"term": "2022.1", "reportedTotal": 1330, "reason": "SharePoint yêu cầu quyền truy cập nội bộ"},
            {"term": "2021.2", "reportedTotal": 1646, "reason": "SharePoint yêu cầu đăng nhập tài khoản HUST"},
            {"term": "2021.1", "reportedTotal": 1129, "reason": "SharePoint bật chế độ View-only"},
        ],
    }

    (OUT_DIR / "kkht_overview.json").write_text(
        json.dumps(overview_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (OUT_DIR / "kkht_cutoffs_2020.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "terms": cutoffs_2020,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (OUT_DIR / "kkht_stats_by_major_cohort.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "privacyNotice": "Aggregated anonymized statistics only (no PII).",
                "totalRecordsAggregated": len(anon_records),
                "byMajorAndCohort": by_major_cohort,
                "byMajorAllCohorts": by_major_all,
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    print(
        f"KKHT parsed OK: 2020.1={len(cutoffs_2020['2020.1'])}, 2020.2={len(cutoffs_2020['2020.2'])}, "
        f"recipient_records={len(anon_records)}, "
        f"groups_by_cohort={len(by_major_cohort)}, groups_all_cohorts={len(by_major_all)}"
    )


if __name__ == "__main__":
    main()
