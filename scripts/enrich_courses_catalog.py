"""Enrich HUST course catalog from public API and normalize to data/normalized/courses/."""

from __future__ import annotations

import html as html_lib
import json
import re
import time
import urllib.error
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup

ROOT = Path(r"e:\Web_career\porfolioProject\hust-helper")
API_DIR = ROOT / "data" / "api"
HARVEST_DIR = ROOT / "data" / "harvested"
EXTRACTED_CORPUS = ROOT / "data" / "extracted" / "corpus.jsonl"
OUT_DIR = ROOT / "data" / "normalized" / "courses"

API_BASE = "https://student.hust.edu.vn"
DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Content-Type": "application/json",
    "Origin": "https://e.hust.edu.vn",
    "Referer": "https://e.hust.edu.vn/",
}
COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,4}\d{4}[A-Z]?)\b")
NON_HUST_PREFIXES = {
    "ISO", "IEC", "IEEE", "ISBN", "ISSN", "HTTP", "HTML", "UTF",
    "ANSI", "TCVN", "ASTM", "DIN", "COVID", "TOEIC", "IELTS",
}


def strip_html(raw: str | None) -> str:
    if not raw:
        return ""
    soup = BeautifulSoup(html_lib.unescape(str(raw)), "html.parser")
    txt = re.sub(r"\s+", " ", soup.get_text(" ", strip=True)).strip()
    return txt


def parse_credit_info(credit_info: str, fallback_credit: int | float) -> dict[str, Any]:
    """Parse '3(3-1-0-6)' or '2-1-0-4' into credits, lt, bt, tn, th."""
    ci = (credit_info or "").strip()
    m = re.match(r"^\s*(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\)", ci)
    if m:
        return {
            "credits": float(m.group(1)) if "." in m.group(1) else int(m.group(1)),
            "lt": float(m.group(2)),
            "bt": float(m.group(3)),
            "tn": float(m.group(4)),
            "th": float(m.group(5)),
        }
    m2 = re.match(r"^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*$", ci)
    if m2:
        c_val = float(fallback_credit) if fallback_credit and float(fallback_credit) >= 0 else 0
        return {
            "credits": int(c_val) if c_val == int(c_val) else c_val,
            "lt": float(m2.group(1)),
            "bt": float(m2.group(2)),
            "tn": float(m2.group(3)),
            "th": float(m2.group(4)),
        }
    c_val = float(fallback_credit) if fallback_credit and float(fallback_credit) >= 0 else 0
    return {
        "credits": int(c_val) if c_val == int(c_val) else c_val,
        "lt": 0.0,
        "bt": 0.0,
        "tn": 0.0,
        "th": 0.0,
    }


def compute_tchp(course_id: str, name_vi: str, credits: float, lt: float, bt: float, tn: float) -> tuple[float, str]:
    """Compute standard HUST Tín chỉ học phí (TCHP) per Phụ lục II QĐ 12006/QĐ-ĐHBK."""
    cid = course_id.upper()
    nl = (name_vi or "").lower()

    if cid.startswith("MIL"):
        return 0.0, "military_education_package"
    if cid.startswith("PE"):
        pe_tc = max(credits, 1.0)
        return round(pe_tc * 1.5, 2), "physical_education_1.5x"

    # Special Phụ lục II rules take precedence over raw hour counts (e.g. ĐATN/TTTN/Project)
    if credits > 0:
        if (
            cid.endswith("4995")
            or cid.endswith("4996")
            or cid.endswith("4998")
            or cid.endswith("5995")
            or any(
                k in nl
                for k in (
                    "đồ án tốt nghiệp",
                    "khóa luận tốt nghiệp",
                    "thực tập tốt nghiệp",
                    "bachelor thesis",
                    "engineer thesis",
                    "graduation thesis",
                    "graduation internship",
                )
            )
        ):
            if "thực tập tốt nghiệp" in nl or "graduation internship" in nl:
                return round(credits * 2.5, 2), "graduation_internship_2.5x"
            return round(credits * 2.5, 2), "graduation_thesis_2.5x"

        if "thí nghiệm chuyên ngành" in nl or "specialized lab" in nl:
            return round(credits * 3.0, 2), "specialized_lab_3.0x"

        if any(
            k in nl
            for k in (
                "thực tập kỹ thuật",
                "thực tập cơ sở",
                "thực tập nhận thức",
                "thực tập xưởng",
                "engineering internship",
                "internship",
                "practicum",
            )
        ):
            return round(credits * 2.0, 2), "internship_2.0x"

        if (lt == 0 and bt == 0) and (
            nl.startswith("đồ án")
            or nl.startswith("project ")
            or re.search(r"\bproject\s+[i1-3v]+", nl)
        ):
            return round(credits * 2.0, 2), "course_project_2.0x"

    if lt + bt + tn > 0:
        tchp = round(lt * 1.0 + bt * 1.0 + tn * 1.5, 2)
        return tchp, "hours_formula_1_1_1.5"
    if credits > 0:
        if any(k in nl for k in ("thực tập",)):
            return round(credits * 2.0, 2), "internship_2.0x"
        if any(k in nl for k in ("đồ án", "project")):
            return round(credits * 2.0, 2), "course_project_2.0x"
        return round(credits * 1.0, 2), "credit_fallback_1.0x"
    return 0.0, "zero_credit"


def http_get_course(code: str, timeout: int = 15) -> tuple[str, str, dict[str, Any] | None]:
    url = f"{API_BASE}/api/v1/courses/{code}"
    backoffs = (0.4, 1.2)
    for attempt in range(len(backoffs) + 1):
        req = urllib.request.Request(url, headers=DEFAULT_HEADERS, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                payload = json.loads(raw)
                if resp.status == 200 and isinstance(payload, dict):
                    payload["api_url"] = url
                    payload["fetched_at"] = datetime.now(timezone.utc).isoformat()
                    m = re.match(r"^([A-Z]+)", str(payload.get("courseId") or code))
                    payload["course_prefix"] = m.group(1) if m else ""
                    return code, "ok", payload
        except urllib.error.HTTPError as err:
            if err.code == 404:
                return code, "not_found", None
            if err.code not in (429, 500, 502, 503, 504):
                return code, f"http_{err.code}", None
        except Exception:
            pass
        if attempt < len(backoffs):
            time.sleep(backoffs[attempt])
    return code, "error", None


def collect_new_candidate_codes(existing_codes: set[str], known_not_found: set[str]) -> list[str]:
    found: set[str] = set()

    def scan_text(txt: str) -> None:
        for code in COURSE_CODE_RE.findall(txt):
            m = re.match(r"^([A-Z]+)", code)
            if m and m.group(1) in NON_HUST_PREFIXES:
                continue
            if code not in existing_codes and code not in known_not_found:
                found.add(code)

    if HARVEST_DIR.exists():
        for jp in HARVEST_DIR.glob("*.json"):
            scan_text(jp.read_text(encoding="utf-8", errors="ignore"))

    if EXTRACTED_CORPUS.exists():
        with EXTRACTED_CORPUS.open("r", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                rec = json.loads(line)
                # Normalize spaces around digits for OCR cases like "IT 3011"
                txt = rec.get("full_text", "")
                scan_text(txt)
                for m in re.finditer(r"\b([A-Z]{2,4})\s+(\d{4}[A-Z]?)\b", txt):
                    code = m.group(1) + m.group(2)
                    if m.group(1) not in NON_HUST_PREFIXES and code not in existing_codes and code not in known_not_found:
                        found.add(code)

    return sorted(found)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    raw_courses: dict[str, dict[str, Any]] = {}

    courses_jsonl = API_DIR / "courses.jsonl"
    with courses_jsonl.open("r", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            obj = json.loads(line)
            cid = str(obj.get("courseId") or obj.get("id") or "").strip().upper()
            if cid:
                raw_courses[cid] = obj

    extra_jsonl = API_DIR / "courses_extra.jsonl"
    if extra_jsonl.exists():
        with extra_jsonl.open("r", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                obj = json.loads(line)
                cid = str(obj.get("courseId") or obj.get("id") or "").strip().upper()
                if cid:
                    raw_courses[cid] = obj

    idx_path = API_DIR / "courses_index.json"
    known_not_found: set[str] = set()
    if idx_path.exists():
        idx_obj = json.loads(idx_path.read_text(encoding="utf-8"))
        known_not_found = set(idx_obj.get("not_found") or [])

    candidates = collect_new_candidate_codes(set(raw_courses.keys()), known_not_found)
    print(f"Existing raw courses: {len(raw_courses)}, new candidates to query: {len(candidates)}")

    newly_fetched: list[dict[str, Any]] = []
    new_not_found = 0
    if candidates and "--offline" not in __import__("sys").argv:
        with ThreadPoolExecutor(max_workers=10) as pool:
            futs = {pool.submit(http_get_course, code): code for code in candidates}
            for fut in as_completed(futs):
                code, status, payload = fut.result()
                if status == "ok" and payload:
                    cid = str(payload.get("courseId") or code).strip().upper()
                    raw_courses[cid] = payload
                    newly_fetched.append(payload)
                elif status == "not_found":
                    new_not_found += 1

        if newly_fetched:
            with extra_jsonl.open("a", encoding="utf-8") as f:
                for item in sorted(newly_fetched, key=lambda x: str(x.get("courseId") or "")):
                    f.write(json.dumps(item, ensure_ascii=False) + "\n")

    print(f"Newly fetched from API: {len(newly_fetched)} (not_found={new_not_found}), total courses={len(raw_courses)}")

    # Build clean normalized catalog
    catalog: dict[str, dict[str, Any]] = {}
    by_prefix: dict[str, list[str]] = defaultdict(list)

    for cid in sorted(raw_courses.keys()):
        c = raw_courses[cid]
        ci_parsed = parse_credit_info(str(c.get("creditInfo") or ""), c.get("credit") or 0)
        credits_val = float(ci_parsed["credits"])
        tchp, tchp_rule = compute_tchp(
            cid,
            str(c.get("name") or ""),
            credits_val,
            ci_parsed["lt"],
            ci_parsed["bt"],
            ci_parsed["tn"],
        )
        m_pref = re.match(r"^([A-Z]+)", cid)
        prefix = m_pref.group(1) if m_pref else ""
        root_unit = c.get("_rootUnit") or {}
        outlines = [u for u in (c.get("outlineUrls") or []) if isinstance(u, str) and u.strip()]
        syllabi = [u for u in (c.get("syllabus") or []) if isinstance(u, str) and u.strip()]

        clean_rec = {
            "courseId": cid,
            "prefix": prefix,
            "nameVi": re.sub(r"\s+", " ", str(c.get("name") or "")).strip(),
            "nameEn": re.sub(r"\s+", " ", str(c.get("nameEn") or "")).strip(),
            "credits": ci_parsed["credits"],
            "creditInfo": str(c.get("creditInfo") or ""),
            "hours": {
                "lt": ci_parsed["lt"],
                "bt": ci_parsed["bt"],
                "tn": ci_parsed["tn"],
                "th": ci_parsed["th"],
            },
            "tchpStandard": tchp,
            "tchpRule": tchp_rule,
            "examWeight": c.get("examWeight"),
            "rootUnitName": str(root_unit.get("commonName") or root_unit.get("name") or (c.get("rootNames")[0] if c.get("rootNames") else "")),
            "rootUnitAbbr": str(root_unit.get("abbrName") or ""),
            "outlineUrls": outlines,
            "syllabusUrls": syllabi,
            "lastSemesters": c.get("lastSemesters") or [],
            "resumeVi": strip_html(c.get("resume") or c.get("description"))[:600],
            "apiUrl": f"{API_BASE}/api/v1/courses/{cid}",
        }
        catalog[cid] = clean_rec
        by_prefix[prefix].append(cid)

    payload_catalog = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalCourses": len(catalog),
        "courses": catalog,
    }
    (OUT_DIR / "courses_catalog.json").write_text(
        json.dumps(payload_catalog, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (OUT_DIR / "courses_by_prefix.json").write_text(
        json.dumps(
            {
                "generatedAt": datetime.now(timezone.utc).isoformat(),
                "prefixes": {k: sorted(v) for k, v in sorted(by_prefix.items())},
            },
            ensure_ascii=False,
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(catalog)} normalized courses to {OUT_DIR}")


if __name__ == "__main__":
    main()
