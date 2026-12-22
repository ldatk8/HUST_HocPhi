"""Fetch HUST public course details, edu-units, and edu-programs via student.hust.edu.vn API."""

from __future__ import annotations

import argparse
import json
import re
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

API_BASE = "https://student.hust.edu.vn"
DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Content-Type": "application/json",
    "Origin": "https://e.hust.edu.vn",
    "Referer": "https://e.hust.edu.vn/",
}
COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,4}\d{4}[A-Z]?)\b")
PREFIX_RE = re.compile(r"^([A-Z]+)")
NON_HUST_PREFIXES = {
    "ISO",
    "IEC",
    "IEEE",
    "ISBN",
    "ISSN",
    "HTTP",
    "HTML",
    "UTF",
    "ANSI",
    "TCVN",
    "ASTM",
    "DIN",
}


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


def safe_jsonl_dumps(obj: dict[str, Any]) -> str:
    """Serialize dict as single-line UTF-8 JSON safe against Unicode line separators."""
    s = json.dumps(obj, ensure_ascii=False)
    return s.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def http_json(
    url: str,
    method: str = "GET",
    body: dict[str, Any] | None = None,
    timeout: int = 15,
) -> tuple[int, Any]:
    """Perform an HTTP request and return (status_code, parsed_json_or_text)."""
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=DEFAULT_HEADERS, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw)
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            return err.code, json.loads(raw)
        except Exception:
            return err.code, raw


def collect_candidate_codes(
    corpus_path: Path,
    extra_program_json: Path | None,
) -> dict[str, list[str]]:
    """Collect candidate course codes -> sorted list of source relative paths."""
    code_sources: dict[str, set[str]] = defaultdict(set)

    if corpus_path.exists():
        with corpus_path.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                rec = json.loads(line)
                rel_path = rec.get("relative_path", "")
                text = rec.get("full_text", "")
                for code in COURSE_CODE_RE.findall(text):
                    m = PREFIX_RE.match(code)
                    if m and m.group(1) in NON_HUST_PREFIXES:
                        continue
                    if rel_path:
                        code_sources[code].add(rel_path)

    if extra_program_json and extra_program_json.exists():
        prog_data = json.loads(extra_program_json.read_text(encoding="utf-8"))
        for mod in prog_data.get("courseModules", []):
            cid = str(mod.get("courseId") or "").strip().upper()
            if cid and COURSE_CODE_RE.fullmatch(cid):
                m = PREFIX_RE.match(cid)
                if m and m.group(1) in NON_HUST_PREFIXES:
                    continue
                code_sources[cid].add("api/program_detail_EM2_2023.json")

    return {code: sorted(srcs) for code, srcs in sorted(code_sources.items())}


def fetch_single_course(
    code: str,
    found_in_files: list[str],
    timeout: int,
) -> tuple[str, str, dict[str, Any] | str]:
    """Fetch GET /api/v1/courses/{code} with retries on 429/5xx/timeouts."""
    url = f"{API_BASE}/api/v1/courses/{code}"
    backoffs = (0.5, 1.5)
    last_err = ""

    for attempt in range(len(backoffs) + 1):
        try:
            status, payload = http_json(url, method="GET", timeout=timeout)
            if status == 200 and isinstance(payload, dict):
                m = PREFIX_RE.match(str(payload.get("courseId") or code))
                course_prefix = m.group(1) if m else ""
                enriched = dict(payload)
                enriched["api_url"] = url
                enriched["fetched_at"] = utc_now_iso()
                enriched["found_in_files"] = found_in_files
                enriched["course_prefix"] = course_prefix
                return code, "ok", enriched
            if status == 404:
                return code, "not_found", ""
            last_err = f"HTTP {status}: {str(payload)[:160]}"
            if status not in (429, 500, 502, 503, 504):
                return code, "error", last_err
        except Exception as exc:
            last_err = str(exc)

        if attempt < len(backoffs):
            time.sleep(backoffs[attempt])

    return code, "error", last_err


def fetch_edu_units(timeout: int) -> dict[str, Any]:
    """Fetch all HUST edu-units from POST /api/v1/edu-units/query."""
    url = f"{API_BASE}/api/v1/edu-units/query"
    status, units = http_json(url, method="POST", body={}, timeout=timeout)
    if status != 200 or not isinstance(units, list):
        raise RuntimeError(f"Failed to fetch edu-units: HTTP {status}")
    return {
        "api_url": url,
        "method": "POST",
        "fetched_at": utc_now_iso(),
        "count": len(units),
        "units": units,
    }


def fetch_edu_programs(program_ids: list[int], timeout: int) -> dict[str, Any]:
    """Fetch training program systems from POST /api/v1/edu-programs/query."""
    base_url = f"{API_BASE}/api/v1/edu-programs/query"
    programs: list[dict[str, Any]] = []
    seen_ids: set[int] = set()
    batch_size = 40

    for i in range(0, len(program_ids), batch_size):
        batch = program_ids[i : i + batch_size]
        ids_param = ",".join(str(x) for x in batch)
        url = f"{base_url}?ids={ids_param}"
        status, data = http_json(url, method="POST", body={}, timeout=timeout)
        if status == 200 and isinstance(data, list):
            for item in data:
                pid = item.get("id")
                if pid not in seen_ids:
                    seen_ids.add(pid)
                    programs.append(item)

    programs.sort(key=lambda x: x.get("id", 0))
    return {
        "api_url": base_url,
        "method": "POST",
        "fetched_at": utc_now_iso(),
        "requested_ids": program_ids,
        "count": len(programs),
        "programs": programs,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch HUST public course & unit data.")
    parser.add_argument(
        "--corpus",
        type=Path,
        default=Path(r"e:\Web_career\porfolioProject\hust-helper\data\extracted\corpus.jsonl"),
        help="Path to extracted corpus.jsonl.",
    )
    parser.add_argument(
        "--extra-program-json",
        type=Path,
        default=Path(r"e:\Web_career\porfolioProject\hust-helper\data\api\program_detail_EM2_2023.json"),
        help="Optional program-detail JSON whose courseModules codes are also crawled.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path(r"e:\Web_career\porfolioProject\hust-helper\data\api"),
        help="Output directory for edu_units.json, edu_programs.json, courses.jsonl, courses_index.json.",
    )
    parser.add_argument("--workers", type=int, default=10, help="Concurrent worker count (default: 10).")
    parser.add_argument("--timeout", type=int, default=15, help="HTTP timeout in seconds (default: 15).")
    args = parser.parse_args()

    output_dir: Path = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    print("[1/4] Collecting candidate course codes...")
    candidates = collect_candidate_codes(args.corpus, args.extra_program_json)
    print(f"  Candidate codes: {len(candidates)}")

    print("[2/4] Fetching edu-units...")
    edu_units_payload = fetch_edu_units(timeout=args.timeout)
    (output_dir / "edu_units.json").write_text(
        json.dumps(edu_units_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"  Saved {edu_units_payload['count']} edu-units to edu_units.json")

    print(f"[3/4] Fetching courses with {args.workers} workers...")
    valid_courses: list[dict[str, Any]] = []
    not_found: list[str] = []
    errors: dict[str, str] = {}

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {
            pool.submit(fetch_single_course, code, srcs, args.timeout): code
            for code, srcs in candidates.items()
        }
        done_cnt = 0
        total_cnt = len(futures)
        for fut in as_completed(futures):
            code, status, payload = fut.result()
            done_cnt += 1
            if status == "ok" and isinstance(payload, dict):
                valid_courses.append(payload)
            elif status == "not_found":
                not_found.append(code)
            else:
                errors[code] = str(payload)
            if done_cnt % 250 == 0 or done_cnt == total_cnt:
                print(
                    f"  Progress: {done_cnt}/{total_cnt} "
                    f"(valid={len(valid_courses)}, not_found={len(not_found)}, errors={len(errors)})"
                )

    valid_courses.sort(key=lambda c: str(c.get("courseId") or c.get("id") or ""))
    not_found.sort()

    courses_jsonl_path = output_dir / "courses.jsonl"
    with courses_jsonl_path.open("w", encoding="utf-8") as f:
        for c in valid_courses:
            f.write(safe_jsonl_dumps(c) + "\n")

    by_prefix: Counter[str] = Counter()
    all_program_ids: set[int] = set()
    courses_with_outlines = 0
    total_outline_urls = 0
    light_courses: list[dict[str, Any]] = []

    for c in valid_courses:
        prefix = c.get("course_prefix", "")
        by_prefix[prefix] += 1
        pids = c.get("programIds") or []
        for pid in pids:
            if isinstance(pid, int):
                all_program_ids.add(pid)
        outlines = [u for u in (c.get("outlineUrls") or []) if isinstance(u, str) and u.strip()]
        if outlines:
            courses_with_outlines += 1
            total_outline_urls += len(outlines)
        light_courses.append(
            {
                "courseId": c.get("courseId"),
                "name": c.get("name"),
                "nameEn": c.get("nameEn"),
                "credit": c.get("credit"),
                "creditInfo": c.get("creditInfo"),
                "examWeight": c.get("examWeight"),
                "course_prefix": prefix,
                "api_url": c.get("api_url"),
                "outlineUrls": outlines,
                "programIds": pids,
                "programDetailIds_count": len(c.get("programDetailIds") or []),
                "found_in_files": c.get("found_in_files", []),
            }
        )

    print("[4/4] Fetching edu-programs...")
    edu_programs_payload = fetch_edu_programs(sorted(all_program_ids), timeout=args.timeout)
    (output_dir / "edu_programs.json").write_text(
        json.dumps(edu_programs_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"  Saved {edu_programs_payload['count']} edu-programs to edu_programs.json")

    index_payload = {
        "generated_at": utc_now_iso(),
        "summary": {
            "total_candidate_codes": len(candidates),
            "valid_courses": len(valid_courses),
            "not_found_codes": len(not_found),
            "errors": len(errors),
            "courses_with_outline_urls": courses_with_outlines,
            "total_outline_urls": total_outline_urls,
            "edu_units_count": edu_units_payload["count"],
            "edu_programs_count": edu_programs_payload["count"],
            "by_prefix": dict(sorted(by_prefix.items())),
        },
        "courses": light_courses,
        "not_found": not_found,
        "errors": errors,
    }
    (output_dir / "courses_index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"\nDone: valid_courses={len(valid_courses)}, not_found={len(not_found)}, "
        f"errors={len(errors)}, courses_with_outline_urls={courses_with_outlines}"
    )


if __name__ == "__main__":
    main()
