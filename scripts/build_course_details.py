"""Build sanitized normalized course_details.json from data/api/courses*.jsonl."""

from __future__ import annotations

import glob
import html
import json
import re
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API_DIR = ROOT / "data" / "api"
CURRICULA_DIR = ROOT / "data" / "normalized" / "curricula"
OUT_PATH = ROOT / "data" / "normalized" / "courses" / "course_details.json"


class SimpleTextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "li":
            self.parts.append("\n• ")
        elif tag in ("p", "div", "br", "tr", "h1", "h2", "h3", "h4"):
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        self.parts.append(data)

    def get_text(self) -> str:
        txt = html.unescape("".join(self.parts))
        lines = [re.sub(r"[ \t\xa0]+", " ", line).strip() for line in txt.splitlines()]
        lines = [line for line in lines if line and line != "•"]
        return "\n".join(lines).strip()


def strip_html(raw: object) -> str:
    if not raw or not isinstance(raw, str):
        return ""
    parser = SimpleTextExtractor()
    try:
        parser.feed(raw)
        return parser.get_text()
    except Exception:
        return re.sub(r"<[^>]+>", " ", html.unescape(raw)).strip()


def parse_books(raw_list: object, fallback_list: object) -> list[dict[str, str]]:
    books: list[dict[str, str]] = []
    seen: set[str] = set()
    src: list[object] = []

    if isinstance(raw_list, list) and raw_list:
        src = raw_list
    elif isinstance(fallback_list, list):
        for item in fallback_list:
            if isinstance(item, str):
                try:
                    src.append(json.loads(item))
                except Exception:
                    t = item.strip()
                    if t:
                        src.append({"title": t})
            elif isinstance(item, dict):
                src.append(item)

    for item in src:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        if not title:
            continue
        authors = str(item.get("authors") or "").strip()
        year = str(item.get("year") or "").strip()
        publisher = str(item.get("publisher") or "").strip()

        dedup_key = f"{title.lower()}|{authors.lower()}|{year}"
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        entry: dict[str, str] = {"title": title}
        if authors:
            entry["authors"] = authors
        if year and year != "0":
            entry["year"] = year
        if publisher:
            entry["publisher"] = publisher
        books.append(entry)

    return books


def main() -> None:
    used_codes: set[str] = set()
    for fp in glob.glob(str(CURRICULA_DIR / "*.json")):
        with open(fp, encoding="utf-8") as f:
            d = json.load(f)
        for c in d.get("courses", []):
            cid = str(c.get("courseId") or "").strip().upper()
            if cid:
                used_codes.add(cid)

    # Also include course IDs referenced by courses_catalog.json if present
    details: dict[str, dict[str, object]] = {}
    for fname in ("courses.jsonl", "courses_extra.jsonl"):
        api_file = API_DIR / fname
        if not api_file.exists():
            continue
        with api_file.open(encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                r = json.loads(line)
                cid = str(r.get("courseId") or r.get("id") or "").strip().upper()
                if not cid or cid not in used_codes or cid in details:
                    continue

                root_names = r.get("rootNames") or []
                unit_name = str(root_names[0]).strip() if root_names else ""
                syllabus_urls = [
                    u for u in (r.get("syllabus") or []) if isinstance(u, str) and u.startswith("http")
                ]
                outline_urls = [
                    u for u in (r.get("outlineUrls") or []) if isinstance(u, str) and u.startswith("http")
                ]
                # Deduplicate URLs preserving order
                syllabus_urls = list(dict.fromkeys(syllabus_urls))
                outline_urls = list(dict.fromkeys(outline_urls))

                details[cid] = {
                    "courseId": cid,
                    "nameVi": str(r.get("name") or "").strip(),
                    "nameEn": str(r.get("nameEn") or "").strip(),
                    "credits": r.get("credit"),
                    "creditInfo": str(r.get("creditInfo") or "").strip(),
                    "ects": r.get("ects"),
                    "examWeight": r.get("examWeight"),
                    "unitName": unit_name,
                    "resumeVi": strip_html(r.get("resume")),
                    "resumeEn": strip_html(r.get("resumeEn")),
                    "descriptionVi": strip_html(r.get("description")),
                    "descriptionEn": strip_html(r.get("descriptionEn")),
                    "syllabusUrls": syllabus_urls,
                    "outlineUrls": outline_urls,
                    "textBooks": parse_books(r.get("_textBooks"), r.get("textBooks")),
                    "refBooks": parse_books(r.get("_refBooks"), r.get("refBooks")),
                    "lastSemesters": sorted(
                        {str(s) for s in (r.get("lastSemesters") or []) if str(s).strip()}
                    )[-8:],
                }

    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "totalCourses": len(details),
        "courses": dict(sorted(details.items())),
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    size_mb = OUT_PATH.stat().st_size / 1024 / 1024
    print(f"Wrote {OUT_PATH} ({len(details)}/{len(used_codes)} courses, {size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
