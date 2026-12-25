"""Normalize HUST timetable CSV into clean JSON datasets under data/normalized/timetable/."""

from __future__ import annotations

import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
INPUT_CSV = ROOT / "data" / "TKB20262-FULL(Sheet1) (1).csv"
OUT_DIR = ROOT / "data" / "normalized" / "timetable"
OUT_TIMETABLE = OUT_DIR / "timetable_20262.json"
OUT_INDEX = OUT_DIR / "timetable_index.json"

REQUIRED_HEADERS = {"Kỳ", "Trường_Viện_Khoa", "Mã_lớp", "Mã_lớp_kèm", "Mã_HP"}


def clean_str(val: str | None) -> str:
    if val is None:
        return ""
    s = val.strip()
    return "" if s.upper() == "NULL" else s


def parse_int(val: str | None) -> int | None:
    s = clean_str(val)
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        return None


def parse_period(val: str | None) -> int | None:
    n = parse_int(val)
    if n is not None and 1 <= n <= 6:
        return n
    return None


def parse_day_of_week(val: str | None) -> int | None:
    s = clean_str(val).upper()
    if not s:
        return None
    if s in {"CN", "CHU NHAT", "CHỦ NHẬT"}:
        return 8
    try:
        d = int(s)
        return d if 2 <= d <= 8 else None
    except ValueError:
        return None


def parse_time_range(val: str | None) -> tuple[str, int, int] | None:
    s = clean_str(val)
    if not s:
        return None
    m = re.match(r"^(\d{2})(\d{2})\s*-\s*(\d{2})(\d{2})$", s)
    if not m:
        return None
    sh, sm, eh, em = map(int, m.groups())
    return f"{sh:02d}{sm:02d}-{eh:02d}{em:02d}", sh * 60 + sm, eh * 60 + em


def parse_weeks(val: str | None) -> tuple[str, list[int]]:
    raw = clean_str(val).strip(" ,;")
    if not raw:
        return "", []
    weeks: set[int] = set()
    for part in raw.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            bounds = token.split("-", 1)
            try:
                start = int(bounds[0].strip())
                end = int(bounds[1].strip())
                if start <= end:
                    weeks.update(range(start, end + 1))
                else:
                    weeks.update(range(end, start + 1))
            except ValueError:
                continue
        else:
            try:
                weeks.add(int(token))
            except ValueError:
                continue
    return raw, sorted(weeks)


def parse_banner(rows: list[list[str]]) -> tuple[dict[str, str], int]:
    title = ""
    header_idx = -1
    for i, row in enumerate(rows[:20]):
        joined_cells = [c.strip() for c in row if c and c.strip()]
        if not joined_cells:
            continue
        cell_set = set(joined_cells)
        if REQUIRED_HEADERS.issubset(cell_set):
            header_idx = i
            break
        if not title:
            title = " ".join(joined_cells)

    if header_idx == -1:
        raise ValueError("Không tìm thấy dòng header chứa các cột bắt buộc.")

    term_match = re.search(r"KỲ\s*(\d{5})", title, flags=re.IGNORECASE)
    term_code = term_match.group(1) if term_match else "20262"
    term = f"{term_code[:4]}.{term_code[4:]}" if len(term_code) == 5 else term_code

    date_match = re.search(r"(\d{2}\.\d{2}\.\d{4})", title)
    updated_at = date_match.group(1) if date_match else ""

    return {
        "term": term,
        "termCode": term_code,
        "title": title,
        "updatedAt": updated_at,
    }, header_idx


def main() -> None:
    with INPUT_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))

    banner_meta, header_idx = parse_banner(rows)
    headers = [h.strip() for h in rows[header_idx]]
    data_rows = rows[header_idx + 1 :]

    classes_map: dict[str, dict[str, Any]] = {}
    session_seen: dict[str, set[tuple[Any, ...]]] = defaultdict(set)
    schools: set[str] = set()
    program_types: set[str] = set()
    all_weeks: set[int] = set()
    total_valid_rows = 0

    for row in data_rows:
        if not row or not any(c.strip() for c in row):
            continue
        if len(row) < len(headers):
            row = row + [""] * (len(headers) - len(row))
        rec = {headers[i]: row[i] for i in range(len(headers))}

        class_id = clean_str(rec.get("Mã_lớp"))
        if not class_id:
            continue
        total_valid_rows += 1

        raw_companion = clean_str(rec.get("Mã_lớp_kèm"))
        companion_id = (
            raw_companion if (raw_companion and raw_companion != class_id) else None
        )

        course_id = clean_str(rec.get("Mã_HP")).upper()
        school_abbr = clean_str(rec.get("Trường_Viện_Khoa"))
        program_group = clean_str(rec.get("Mã_QL"))
        if school_abbr:
            schools.add(school_abbr)
        if program_group:
            program_types.add(program_group)

        if class_id not in classes_map:
            classes_map[class_id] = {
                "classId": class_id,
                "companionClassId": companion_id,
                "courseId": course_id,
                "courseNameVi": clean_str(rec.get("Tên_HP")),
                "courseNameEn": clean_str(rec.get("Tên_HP_Tiếng_Anh")),
                "creditInfo": clean_str(rec.get("Khối_lượng")),
                "note": clean_str(rec.get("Ghi_chú")),
                "schoolAbbr": school_abbr,
                "classType": clean_str(rec.get("Loại_lớp")),
                "requiresLab": clean_str(rec.get("Cần_TN")).upper() == "TN",
                "registeredCount": parse_int(rec.get("SLĐK")),
                "maxCapacity": parse_int(rec.get("SL_Max")),
                "status": clean_str(rec.get("Trạng_thái")),
                "openBatch": clean_str(rec.get("Đợt_mở")),
                "programGroup": program_group,
                "teachingType": clean_str(rec.get("TeachingType")),
                "warningNote": clean_str(rec.get("Chú ý")),
                "sessions": [],
            }

        day_of_week = parse_day_of_week(rec.get("Thứ"))
        if day_of_week is None:
            continue

        time_parsed = parse_time_range(rec.get("Thời_gian"))
        if time_parsed is None:
            time_range, start_minutes, end_minutes = (
                clean_str(rec.get("Thời_gian")),
                0,
                0,
            )
        else:
            time_range, start_minutes, end_minutes = time_parsed

        weeks_raw, weeks = parse_weeks(rec.get("Tuần"))
        all_weeks.update(weeks)

        session_obj = {
            "sessionNo": parse_int(rec.get("Buổi_số")),
            "dayOfWeek": day_of_week,
            "timeRange": time_range,
            "startMinutes": start_minutes,
            "endMinutes": end_minutes,
            "shift": clean_str(rec.get("Kíp")),
            "startPeriod": parse_period(rec.get("BĐ")),
            "endPeriod": parse_period(rec.get("KT")),
            "weeksRaw": weeks_raw,
            "weeks": weeks,
            "room": clean_str(rec.get("Phòng")),
        }

        dedup_key = (
            session_obj["sessionNo"],
            session_obj["dayOfWeek"],
            session_obj["timeRange"],
            session_obj["weeksRaw"],
            session_obj["room"],
        )
        if dedup_key not in session_seen[class_id]:
            session_seen[class_id].add(dedup_key)
            classes_map[class_id]["sessions"].append(session_obj)

    classes = list(classes_map.values())
    for cls in classes:
        cls["sessions"].sort(
            key=lambda s: (
                s["sessionNo"] if s["sessionNo"] is not None else 9999,
                s["dayOfWeek"],
                s["startMinutes"],
            )
        )
    classes.sort(key=lambda c: (c["courseId"], c["classId"]))

    courses_agg: dict[str, dict[str, Any]] = {}
    for cls in classes:
        cid = cls["courseId"]
        entry = courses_agg.get(cid)
        if entry is None:
            entry = {
                "courseId": cid,
                "nameVi": cls["courseNameVi"],
                "nameEn": cls["courseNameEn"],
                "creditInfo": cls["creditInfo"],
                "classCount": 0,
                "programGroups": set(),
                "classTypes": set(),
                "openCount": 0,
            }
            courses_agg[cid] = entry
        entry["classCount"] += 1
        if cls["programGroup"]:
            entry["programGroups"].add(cls["programGroup"])
        if cls["classType"]:
            entry["classTypes"].add(cls["classType"])
        if cls["status"].strip().lower() == "đăng ký":
            entry["openCount"] += 1

    courses = [
        {
            "courseId": e["courseId"],
            "nameVi": e["nameVi"],
            "nameEn": e["nameEn"],
            "creditInfo": e["creditInfo"],
            "classCount": e["classCount"],
            "programGroups": sorted(e["programGroups"]),
            "classTypes": sorted(e["classTypes"]),
            "openCount": e["openCount"],
        }
        for e in sorted(courses_agg.values(), key=lambda x: x["courseId"])
    ]

    week_range = [min(all_weeks), max(all_weeks)] if all_weeks else []
    meta = {
        **banner_meta,
        "totalRows": total_valid_rows,
        "totalClasses": len(classes),
        "totalCourses": len(courses),
        "weekRange": week_range,
        "schools": sorted(schools),
        "programTypes": sorted(program_types),
    }

    timetable_payload = {"meta": meta, "classes": classes}
    index_payload = {
        "meta": meta,
        "availableTerms": [
            {
                "term": meta["term"],
                "termCode": meta["termCode"],
                "file": OUT_TIMETABLE.name,
                "updatedAt": meta["updatedAt"],
                "totalClasses": meta["totalClasses"],
                "totalCourses": meta["totalCourses"],
            }
        ],
        "courses": courses,
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with OUT_TIMETABLE.open("w", encoding="utf-8") as f:
        json.dump(timetable_payload, f, ensure_ascii=False, indent=2)
    with OUT_INDEX.open("w", encoding="utf-8") as f:
        json.dump(index_payload, f, ensure_ascii=False, indent=2)

    print(
        f"Rows: {meta['totalRows']}, Classes: {meta['totalClasses']}, Courses: {meta['totalCourses']}"
    )
    print(f"Week range: {meta['weekRange']}")
    print(f"Statuses: {sorted({c['status'] for c in classes})}")
    print(f"{OUT_TIMETABLE.name}: {OUT_TIMETABLE.stat().st_size / (1024 * 1024):.2f} MB")
    print(f"{OUT_INDEX.name}: {OUT_INDEX.stat().st_size / 1024:.2f} KB")

    for target in ("177678", "177679", "178812", "774626", "178277"):
        if target in classes_map:
            print(f"Sample {target}:", json.dumps(classes_map[target], ensure_ascii=False))
    datn = [
        c
        for c in classes
        if c["classType"] in {"ĐATN", "KLTN"}
        or "ĐỒ ÁN TỐT NGHIỆP" in c["courseNameVi"].upper()
    ]
    print(
        f"DATN/KLTN count: {len(datn)}, with empty sessions: {sum(1 for c in datn if not c['sessions'])}"
    )


if __name__ == "__main__":
    main()
