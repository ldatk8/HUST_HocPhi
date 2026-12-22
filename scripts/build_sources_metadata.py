"""Build standalone data/sources_metadata.json from manifest.md and browser logs."""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

WORKSPACE_DIR = Path(r"e:\Web_career\porfolioProject\hust-helper")
DATA_DIR = WORKSPACE_DIR / "data"
MANIFEST_PATH = DATA_DIR / "manifest.md"
OUTPUT_PATH = DATA_DIR / "sources_metadata.json"

TRANSCRIPT_PATHS = [
    Path(r"C:\Users\Lenovo_Laptop\.gemini\antigravity\brain\ad124a08-f2de-42aa-9f07-9e68a0cfdc87\.system_generated\logs\transcript_full.jsonl"),
    Path(r"C:\Users\Lenovo_Laptop\.gemini\antigravity\brain\26d0d152-c689-4742-893d-f1a94778c064\.system_generated\logs\transcript_full.jsonl"),
]

SCHOLARSHIP_RENAME_MAP = {
    "2026-2027_HK1_ds-cap-kkht-hoc-ky-20261.pdf": "ds-cap-kkht-hoc-ky-20261.pdf",
    "2025-2026_HK1_Danh_sach_cap_HBKKHT_2025_1_Dang_web.pdf": "Danh_sach_cap_HBKKHT_2025_1_Dang_web.pdf",
    "2023-2024_HK2_DS_SV_duoc_HB_KKHT_2023_2.pdf": "DS_SV_c_HB_KKHT_c_ng_b_1_.pdf",
    "2020-2021_HK2_Diem_chuan_HB_HK2020_2_ABC.pdf": "i_m_chu_n_HB_HK2020.2_c_c_m_c_ABC.pdf",
    "2020-2021_HK1_Diem_chuan_HB_HK2020_1.pdf": "5._i_m_chu_n_ng_web.pdf",
}

SCHOOL_NAMES = {
    "soict": "Trường Công nghệ Thông tin và Truyền thông",
    "scls": "Trường Hóa và Khoa học Sự sống",
    "sme": "Trường Cơ khí",
    "sem": "Trường Kinh tế",
    "smse": "Trường Vật liệu",
    "fed": "Khoa Khoa học và Công nghệ Giáo dục",
    "sofl": "Khoa Ngoại ngữ",
    "fami": "Khoa Toán – Tin",
    "ctsv": "Ban Công tác Sinh viên / Đại học Bách khoa Hà Nội",
}

DIRECT_URL_FALLBACKS = {
    "2023-2024_HK2_DS_SV_duoc_HB_KKHT_2023_2.pdf": (
        "https://storage.googleapis.com/hust-files/info-portal/files/"
        "DS%20SV%20%C4%91%C6%B0%E1%BB%A3c%20HB%20KKHT%20c%C3%B4ng%20b%E1%BB%91%20(1).pdf"
    ),
}


def load_download_records() -> dict[str, dict[str, str]]:
    """Extract direct_file_url, original_filename, and mime_type from browser logs."""
    records: dict[str, dict[str, str]] = {}
    pattern = re.compile(
        r'"url"\s*:\s*"([^"]+)"\s*,\s*'
        r'"suggestedFilename"\s*:\s*"([^"]+)"\s*,\s*'
        r'"mimeType"\s*:\s*"([^"]+)"\s*,\s*'
        r'"savePath"\s*:\s*"([^"]+)"'
    )
    for tp in TRANSCRIPT_PATHS:
        if not tp.exists():
            continue
        with tp.open("r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                if "downloads_completed" not in line:
                    continue
                obj = json.loads(line)
                content = obj.get("content", "")
                for url, sfn, mime, save_path in pattern.findall(content):
                    base = save_path.replace("\\\\", "\\").split("\\")[-1]
                    records[base] = {
                        "direct_file_url": url,
                        "original_filename": sfn,
                        "mime_type": mime,
                    }
    return records


def extract_cohort_or_term(text: str) -> str:
    """Infer cohort (e.g. K70, K71) or year/term from title or filename."""
    matches = re.findall(r"\bK\d{2}\+?(?:[-–]\d{2})?\b|\b20\d{2}[-–]20\d{2}\s+Kỳ\s+[I12]+\s*\([^)]+\)", text)
    if matches:
        return ", ".join(dict.fromkeys(matches))
    paren = re.findall(r"\(([^)]*(?:K\d{2}|20\d{2}|v\d)[^)]*)\)", text)
    if paren:
        return paren[0]
    return ""


def parse_manifest() -> dict[str, dict[str, str]]:
    """Parse data/manifest.md entries into relative_path -> metadata dict."""
    entries: dict[str, dict[str, str]] = {}
    text = MANIFEST_PATH.read_text(encoding="utf-8")

    # Parse downloaded_at date from header if present
    date_match = re.search(r"tải ngày\s+`(\d{4}-\d{2}-\d{2})`", text)
    downloaded_at = date_match.group(1) if date_match else "2026-12-13"

    # 1. Scholarship table rows
    hb_row_re = re.compile(
        r"^\|\s*\*\*(.+?)\*\*\s*\|\s*`([^`]+)`\s*\|\s*(.+?)\s*\|\s*\[[^\]]+\]\((https?://[^)]+)\)\s*\|",
        re.MULTILINE,
    )
    for term, rel_path, desc, source_url in hb_row_re.findall(text):
        rel_path = rel_path.replace("\\", "/")
        entries[rel_path] = {
            "relative_path": rel_path,
            "category": "hoc-bong-kkht",
            "school_or_unit": "ctsv",
            "school_name": SCHOOL_NAMES["ctsv"],
            "title": f"Học bổng KKHT {term} — {desc}",
            "cohort_or_term": term,
            "source_page_url": source_url,
            "downloaded_at": downloaded_at,
        }

    # 2. Curriculum sections
    current_school = ""
    section_re = re.compile(r"^###\s+2\.\d+\.\s+.+?\(`chuong-trinh-dao-tao/([^/`]+)/`\)")
    item_re = re.compile(
        r"^-\s+`([^`]+)`\s+—\s+(.+?)\s+—\s+\[Nguồn\]\((https?://[^)]+)\)\s*$"
    )
    for line in text.splitlines():
        sec_m = section_re.match(line.strip())
        if sec_m:
            current_school = sec_m.group(1)
            continue
        item_m = item_re.match(line.strip())
        if item_m and current_school:
            filename, title, source_url = item_m.groups()
            rel_path = f"chuong-trinh-dao-tao/{current_school}/{filename}"
            entries[rel_path] = {
                "relative_path": rel_path,
                "category": "chuong-trinh-dao-tao",
                "school_or_unit": current_school,
                "school_name": SCHOOL_NAMES.get(current_school, current_school.upper()),
                "title": title,
                "cohort_or_term": extract_cohort_or_term(f"{title} {filename}"),
                "source_page_url": source_url,
                "downloaded_at": downloaded_at,
            }

    return entries


def main() -> None:
    dl_records = load_download_records()
    entries = parse_manifest()

    actual_files = sorted(
        p.relative_to(DATA_DIR).as_posix()
        for sub in ("chuong-trinh-dao-tao", "hoc-bong-kkht")
        for p in (DATA_DIR / sub).rglob("*")
        if p.is_file()
    )

    missing_in_manifest = [f for f in actual_files if f not in entries]
    if missing_in_manifest:
        raise RuntimeError(f"Files missing from manifest.md: {missing_in_manifest}")

    for rel_path in actual_files:
        meta = entries[rel_path]
        fname = os.path.basename(rel_path)
        dl_key = SCHOLARSHIP_RENAME_MAP.get(fname, fname)
        dl_info = dl_records.get(dl_key, {})

        direct_url = dl_info.get("direct_file_url") or DIRECT_URL_FALLBACKS.get(fname, "")
        meta["direct_file_url"] = direct_url
        meta["original_filename"] = dl_info.get("original_filename", fname)
        meta["mime_type"] = dl_info.get("mime_type", "")

    # Keep deterministic ordering matching actual_files
    ordered = {rel_path: entries[rel_path] for rel_path in actual_files}
    OUTPUT_PATH.write_text(
        json.dumps(ordered, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    missing_source = [k for k, v in ordered.items() if not v.get("source_page_url")]
    missing_direct = [k for k, v in ordered.items() if not v.get("direct_file_url")]
    print(f"Wrote {len(ordered)} entries to {OUTPUT_PATH}")
    print(f"Missing source_page_url: {len(missing_source)} {missing_source}")
    print(f"Missing direct_file_url: {len(missing_direct)} {missing_direct}")


if __name__ == "__main__":
    main()
