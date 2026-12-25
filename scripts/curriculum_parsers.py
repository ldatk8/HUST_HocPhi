"""Precision layout-aware & Docling-powered parsers for all HUST curriculum formats."""

from __future__ import annotations

import difflib
import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Any

import fitz

ROOT = Path(__file__).resolve().parents[1]
DOCLING_CACHE_DIR = ROOT / "data" / "harvested" / "docling_cache"

COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,4}\d{4}[A-Z]?)\b")
COURSE_CODE_SPACE_RE = re.compile(r"\b([A-Z]{2,4})\s+(\d{4}[A-Z]?)\b")
CREDIT_INFO_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\)"
)
NON_COURSE_PREFIXES = {
    "ISO", "IEC", "IEEE", "ISBN", "ISSN", "HTTP", "HTML", "UTF",
    "ANSI", "TCVN", "ASTM", "DIN", "QD", "STT", "CODE", "YEAR",
    "TERM", "PAGE", "PART", "NO", "ORD", "TC", "HP", "KTTT", "CNTT",
}

_DOCLING_CONVERTERS: dict[bool, Any] = {}


def clean_spaces(s: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", s or "")).strip()


def norm_title(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "").lower()
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^0-9a-zà-ỹ\s]", " ", s)
    return " ".join(s.split())


def norm_title_ascii(s: str) -> str:
    """Fold Vietnamese diacritics so 'hoá học' / 'hóa học' / NFD 'liệu' match identically."""
    s = unicodedata.normalize("NFD", s or "").lower()
    s = s.replace("đ", "d")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^0-9a-z\s]", " ", s)
    return " ".join(s.split())


def _normalize_code_text(text: str) -> str:
    return re.sub(r"\b([A-Z]{2})\1(\d{4}[A-Z]?)\b", r"\1\2", text or "")


def find_all_course_codes(text: str) -> list[str]:
    """Extract all valid HUST course codes (including space-separated like 'HE 4053', 'MSE 3151E')."""
    txt = _normalize_code_text(text)
    found: list[str] = []
    seen: set[str] = set()

    pattern = re.compile(r"\b([A-Z]{2,4})\s?(\d{4}[A-Z]?)\b")
    for m in pattern.finditer(txt):
        pref = m.group(1).upper()
        if pref in NON_COURSE_PREFIXES:
            continue
        cid = f"{pref}{m.group(2).upper()}"
        if cid not in seen:
            seen.add(cid)
            found.append(cid)
    return found


def find_course_code(text: str) -> str | None:
    codes = find_all_course_codes(text)
    return codes[0] if codes else None


def extract_credit_info(text: str) -> tuple[str, float]:
    m = CREDIT_INFO_RE.search(text or "")
    if m:
        tc = float(m.group(1))
        ci = f"{int(tc) if tc == int(tc) else tc}({m.group(2)}-{m.group(3)}-{m.group(4)}-{m.group(5)})"
        return ci, tc
    cleaned = re.sub(r"-\s+", "-", text or "")
    m2 = CREDIT_INFO_RE.search(cleaned)
    if m2:
        tc = float(m2.group(1))
        ci = f"{int(tc) if tc == int(tc) else tc}({m2.group(2)}-{m2.group(3)}-{m2.group(4)}-{m2.group(5)})"
        return ci, tc
    return "", 0.0


def canonicalize_block_name(raw_line: str) -> tuple[str, str, int | None, bool]:
    """Classify a block/sub-block header into (main_block, sub_block, required_credits, is_elective)."""
    txt = clean_spaces(raw_line)
    req_tc: int | None = None
    m_tc = re.search(r"(\d{1,3})\s*(?:TC|Tín chỉ|Credits?|CrH|CHr)\b", txt, re.I)
    if m_tc:
        req_tc = int(m_tc.group(1))
    else:
        m_end = re.search(r"\b(\d{1,3})\s*$", txt)
        if m_end and 1 <= int(m_end.group(1)) <= 180:
            req_tc = int(m_end.group(1))

    clean = re.sub(r"\([^)]*\)", "", txt).strip()
    clean = re.sub(r"\s+\d{1,3}\s*(?:TC|Tín chỉ|Credits?|CrH|CHr)?\s*$", "", clean, flags=re.I).strip()
    lower = txt.lower()
    ascii_low = norm_title_ascii(txt)

    if any(
        k in lower or k in ascii_low
        for k in (
            "mô đun", "mô-đun", "mo dun", "module", "modul ",
            "định hướng", "dinh huong", "concentration",
            "selective", "seletive", "elective", "tu chon", "tự chọn",
        )
    ) and "thể dục" not in lower and "the duc" not in ascii_low:
        return "Tự chọn theo định hướng ứng dụng", clean or txt, req_tc, True

    if (
        ("bắt buộc" in lower or "bat buoc" in ascii_low)
        and "kiến thức" not in lower
        and "kien thuc" not in ascii_low
        and "compulsory specialized" not in lower
    ):
        return "__SUB_MANDATORY__", clean or "Bắt buộc", req_tc, False

    if (
        "lý luận chính trị" in lower
        or "pháp luật đại cương" in lower
        or "political theory" in lower
        or "laws and politics" in lower
        or "law and politics" in lower
        or re.search(r"ly\s*lu.*n\s*chinh\s*tr|phap\s*lu.*t", ascii_low)
    ):
        return "Lý luận chính trị & Pháp luật đại cương", "", req_tc, False

    if (
        "thể chất" in lower
        or "gd tc" in lower
        or "gdtc" in lower
        or "physical education" in lower
        or re.search(r"giao\s*d.*c\s*th.*\s*ch.*t", ascii_low)
    ):
        return "Giáo dục thể chất", "", req_tc or 5, False

    if (
        "quốc phòng" in lower
        or "gdqp" in lower
        or "military" in lower
        or "civil service" in lower
        or re.search(r"qu.*c\s*ph.*ng|an\s*ninh", ascii_low)
    ):
        return "Giáo dục Quốc phòng – An ninh", "", 0, False

    if (
        "toán và khoa học cơ bản" in lower
        or "khoa học cơ bản" in lower
        or "mathematics and basic" in lower
        or "math and sciences" in lower
        or re.search(r"toan.*khoa\s*h.*c|khoa\s*h.*c\s*c.*ban", ascii_low)
    ):
        return "Toán và Khoa học cơ bản", "", req_tc, False

    if (
        "tiếng anh" in lower
        or "ngoại ngữ" in lower
        or "tiếng nhật" in lower
        or "tiếng pháp" in lower
        or "tiếng đức" in lower
        or "english" in lower
        or "french" in lower
        or "japanese" in lower
        or "german" in lower
        or re.search(r"ngo.*i\s*ng|ti.*ng\s*(?:anh|nhat|duc|phap)", ascii_low)
    ):
        return "Ngoại ngữ", "", req_tc, any(k in lower for k in ("mô đun", "chọn", "elective"))

    if (
        "bổ trợ" in lower
        or "soft skill" in lower
        or "complementary" in lower
        or "kỹ năng xã hội" in lower
        or re.search(r"ki.*n\s*th.*c\s*b.*tr|b.*tr", ascii_low)
    ):
        return "Kiến thức bổ trợ", "", req_tc, False

    if (
        "cơ sở và cốt lõi" in lower
        or "cốt lõi ngành" in lower
        or "cơ sở ngành" in lower
        or "basic and core" in lower
        or "basic core of engineering" in lower
        or "fundamental" in lower
        or re.search(r"co\s*s.*c.*t\s*l.*i", ascii_low)
    ):
        return "Cơ sở và cốt lõi ngành", "", req_tc, False

    if (
        "thực tập" in lower
        or "internship" in lower
        or "practicum" in lower
        or "đồ án tốt nghiệp" in lower
        or "khóa luận" in lower
        or "tốt nghiệp" in lower
        or "bachelor thesis" in lower
        or "research thesis" in lower
        or "research project" in lower
        or "capstone" in lower
        or "graduation" in lower
        or re.search(r"th.*c\s*t.*p|d.*\s*an\s*t.*t\s*nghi|d.*\s*an\s*nghi.*n\s*c", ascii_low)
    ):
        return "Thực tập & Đồ án / Khóa luận tốt nghiệp", clean, req_tc, False

    if (
        "kiến thức chuyên ngành" in lower
        or "specialized knowledge" in lower
        or "specialize subjects" in lower
        or "specialized subjects" in lower
        or "compulsory specialized" in lower
    ):
        return "Kiến thức chuyên ngành", "", req_tc, False

    if "chuyên ngành" in lower or "giáo dục chuyên nghiệp" in lower or "specialized" in lower:
        return clean or "Giáo dục chuyên nghiệp", "", req_tc, False

    return clean, "", req_tc, False


KNOWN_HUST_BLOCKS = {
    "Giáo dục đại cương",
    "Lý luận chính trị & Pháp luật đại cương",
    "Giáo dục thể chất",
    "Giáo dục Quốc phòng – An ninh",
    "Ngoại ngữ",
    "Toán và Khoa học cơ bản",
    "Cơ sở và cốt lõi ngành",
    "Kiến thức chuyên ngành",
    "Kiến thức bổ trợ",
    "Tự chọn theo định hướng ứng dụng",
    "Thực tập & Đồ án / Khóa luận tốt nghiệp",
}


def _detect_semester_columns(pg: fitz.Page) -> dict[int, float]:
    """Detect {sem_num: x_center} from sequential integer headers like '1 2 3 4 5 6 7 8'."""
    words = pg.get_text("words")
    y_bands: dict[int, list[tuple[float, float, str]]] = {}
    for x0, y0, x1, y1, w, *_ in words:
        w_s = w.strip()
        if re.fullmatch(r"\d{1,2}", w_s) and 1 <= int(w_s) <= 10 and x0 > 260:
            yk = round(y0 / 4) * 4
            y_bands.setdefault(yk, []).append((x0, x1, w_s))

    best_map: dict[int, float] = {}
    best_score = 0
    for yk in sorted(y_bands):
        band: list[tuple[float, float, str]] = []
        for dy in (-4, 0, 4):
            band.extend(y_bands.get(yk + dy, []))
        band.sort(key=lambda t: t[0])
        vals: list[tuple[int, float]] = []
        for x0, x1, ws in band:
            num = int(ws)
            xc = (x0 + x1) / 2.0
            if not vals or abs(xc - vals[-1][1]) > 4:
                vals.append((num, xc))

        seq: dict[int, float] = {}
        expected = 1
        for num, xc in vals:
            if num == expected:
                seq[num] = xc
                expected += 1
        if len(seq) >= 4 and len(seq) > best_score:
            xs = list(seq.values())
            diffs = [xs[i + 1] - xs[i] for i in range(len(xs) - 1)]
            if min(diffs) >= 8 and max(diffs) <= 60:
                best_score = len(seq)
                best_map = seq
    return best_map


HARD_STOP_LINE_RE = re.compile(
    r"^(?:"
    r"(?:II\.?\s*)?BẬC\s+THẠC\s+SĨ"
    r"|BẬC\s+KỸ\s+SƯ\s*\("
    r"|II\.?\s*CHƯƠNG\s+TRÌNH\s+THẠC\s+SĨ"
    r"|4\.?\s+MÔ\s+TẢ\s+TÓM\s+TẮT"
    r"|5\.?\s+QUÁ\s+TRÌNH\s+CẬP\s+NHẬT"
    r"|COURSE\s+OUTLINES?"
    r"|MÔ\s+TẢ\s+TÓM\s+TẮT\s+HỌC\s+PHẦN"
    r"|CHƯƠNG\s+TRÌNH\s+KỸ\s+SƯ\s*\("
    r"|CHƯƠNG\s+TRÌNH\s+TÍCH\s+HỢP\s+BẬC\s+THẠC\s+SĨ"
    r")",
    re.I,
)


def parse_pdf_semester_grid(
    pdf_path: Path,
    *,
    stop_at_outlines: bool = True,
    max_semesters: int = 10,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse HUST curriculum tables using PyMuPDF word coordinates for exact semester mapping."""
    doc = fitz.open(pdf_path)
    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}

    try:
        sem_col_x: dict[int, float] = {}
        started_schedule = False
        current_block = "Giáo dục đại cương"
        current_sub_block = ""
        current_elective = False
        pe_elective_idx = 0

        for pno in range(len(doc)):
            pg = doc[pno]
            page_txt = pg.get_text("text")
            page_low = page_txt.lower()

            detected = _detect_semester_columns(pg)
            if detected:
                sem_col_x = {k: v for k, v in detected.items() if k <= max_semesters}
                started_schedule = True

            if not sem_col_x:
                if not (
                    any(k in page_low for k in ("kế hoạch học tập", "standard schedule", "kỳ học", "semester", "mã số"))
                    and find_course_code(page_txt)
                ):
                    continue
                if re.search(r"mục lục|content\)|\.{6,}", page_low):
                    continue

            xs_sorted = sorted(sem_col_x.values()) if sem_col_x else []
            sem_left_bound = (xs_sorted[0] - 12) if xs_sorted else 390.0
            col_tol = (
                max(8.0, min(14.0, (xs_sorted[-1] - xs_sorted[0]) / max(1, (len(xs_sorted) - 1) * 1.9)))
                if len(xs_sorted) >= 2
                else 11.0
            )

            words = pg.get_text("words")
            y_lines: dict[int, list[tuple[float, float, str]]] = {}
            for x0, y0, x1, y1, w, *_ in words:
                if y0 > 770 or y0 < 45:
                    continue
                yk = round(y0 / 4) * 4
                y_lines.setdefault(yk, []).append((x0, x1, w))

            sorted_ys = sorted(y_lines.keys())

            # Compute per-page stop_y so rows ABOVE outline/master headings (e.g. IT-E7 p.16, IT-TN p.12) are kept,
            # and break the outer page loop AFTER this page so Master's/outline pages (ME-TN p.5, MS5 p.18) never leak in!
            stop_y = 9999
            hit_hard_stop = False
            if started_schedule:
                for yk in sorted_ys:
                    row_txt = clean_spaces(" ".join(w for _, _, w in sorted(y_lines[yk], key=lambda t: t[0])))
                    low_row = row_txt.lower()
                    if re.search(r"\.{4,}", row_txt):
                        continue
                    if stop_at_outlines and HARD_STOP_LINE_RE.match(row_txt):
                        if "chương trình đào tạo" not in low_row:
                            stop_y = yk
                            hit_hard_stop = True
                            break
                    if stop_at_outlines and (
                        low_row.startswith("mục tiêu:")
                        or low_row.startswith("mô tả học phần:")
                        or low_row.startswith("- học phần tiên quyết")
                        or low_row.startswith("học phần tiên quyết")
                    ):
                        stop_y = yk
                        hit_hard_stop = True
                        break

            anchor_indices: list[int] = []
            for idx, yk in enumerate(sorted_ys):
                if yk >= stop_y:
                    break
                row_words = sorted(y_lines[yk], key=lambda t: t[0])
                left_txt = clean_spaces(" ".join(w for x0, _, w in row_words if x0 < sem_left_bound))
                if find_course_code(left_txt) or re.search(r"tự chọn thể dục\s*\d", left_txt, re.I):
                    anchor_indices.append(idx)

            def process_header_band(y_start_idx: int, y_end_idx: int) -> None:
                nonlocal current_block, current_sub_block, current_elective
                for i in range(y_start_idx, y_end_idx):
                    yk = sorted_ys[i]
                    if yk >= stop_y:
                        break
                    rw = sorted(y_lines[yk], key=lambda t: t[0])
                    line_txt = clean_spaces(" ".join(w for _, _, w in rw))
                    low = line_txt.lower()
                    right_quota_hits = []
                    for qy in (yk - 4, yk, yk + 4, yk + 8):
                        for qx0, _, qw in y_lines.get(qy, []):
                            if 340 <= qx0 < sem_left_bound and re.fullmatch(r"\d{1,3}(?:TC)?", qw.strip(), re.I):
                                right_quota_hits.append(int(re.sub(r"\D", "", qw)))
                    if not line_txt or len(line_txt) < 4:
                        continue
                    if line_txt.startswith("(") and line_txt.endswith(")"):
                        continue
                    if re.match(r"^(TT|Ord\.|MÃ SỐ|TÊN HỌC PHẦN|KHỐI|LƯỢNG|KẾ HOẠCH|CHƯƠNG TRÌNH|BẬC CỬ NHÂN|\d{1,3})$", line_txt, re.I):
                        continue
                    if find_course_code(line_txt) or CREDIT_INFO_RE.search(line_txt):
                        continue
                    is_hdr = any(
                        kw in low
                        for kw in (
                            "lý luận chính trị", "giáo dục thể chất", "giáo dục quốc phòng",
                            "tiếng anh", "ngoại ngữ", "toán và khoa học cơ bản",
                            "cơ sở và cốt lõi", "kiến thức bổ trợ", "tự chọn theo định hướng",
                            "mô đun", "mô-đun", "thực tập", "đồ án tốt nghiệp",
                            "khóa luận tốt nghiệp", "bắt buộc", "tự chọn",
                            "mathematics and basic", "basic and core", "elective module",
                            "physical education", "military education", "political theory",
                            "soft skill", "internship", "bachelor thesis",
                        )
                    )
                    if not is_hdr:
                        continue
                    main_b, sub_b, req_tc, is_el = canonicalize_block_name(line_txt)
                    if req_tc is None and right_quota_hits:
                        req_tc = right_quota_hits[0]
                    if main_b == "__SUB_ELECTIVE__":
                        current_elective = True
                        current_sub_block = sub_b
                    elif main_b == "__SUB_MANDATORY__":
                        current_elective = False
                        current_sub_block = ""
                    elif main_b:
                        current_block = main_b
                        current_sub_block = sub_b
                        current_elective = is_el
                        if req_tc and main_b not in block_quotas:
                            block_quotas[main_b] = req_tc

            prev_end_idx = 0
            for pos_in_anchors, anchor_idx in enumerate(anchor_indices):
                process_header_band(prev_end_idx, anchor_idx)
                prev_end_idx = anchor_idx + 1

                ay = sorted_ys[anchor_idx]
                next_ay = (
                    sorted_ys[anchor_indices[pos_in_anchors + 1]]
                    if pos_in_anchors + 1 < len(anchor_indices)
                    else stop_y
                )
                row_words = sorted(y_lines[ay], key=lambda t: t[0])
                left_words = [(x0, x1, w) for x0, x1, w in row_words if x0 < sem_left_bound]

                near_ys = [
                    sorted_ys[j]
                    for j in range(max(0, anchor_idx - 2), min(len(sorted_ys), anchor_idx + 3))
                    if sorted_ys[j] < stop_y
                    and (j == anchor_idx or (abs(sorted_ys[j] - ay) <= 12 and j not in anchor_indices))
                ]
                band_left = []
                for yk in sorted(near_ys):
                    for x0, x1, w in y_lines[yk]:
                        if x0 < sem_left_bound:
                            band_left.append((yk, x0, w))
                band_left.sort()

                anchor_left_txt = clean_spaces(" ".join(w for _, _, w in left_words))
                full_band_txt = clean_spaces(" ".join(w for _, _, w in band_left))

                cid = find_course_code(anchor_left_txt)
                synthetic_title = ""

                if not cid:
                    m_pe = re.search(r"tự chọn thể dục\s*(\d)", anchor_left_txt, re.I)
                    if m_pe:
                        pe_elective_idx = int(m_pe.group(1))
                        cid = f"PE-TC{pe_elective_idx}"
                        synthetic_title = f"Tự chọn Thể dục {pe_elective_idx}"
                    else:
                        continue

                ci_str, tc_val = extract_credit_info(full_band_txt)
                if not ci_str:
                    ci_str, tc_val = extract_credit_info(anchor_left_txt)

                name_words = [
                    w
                    for yk, x0, w in band_left
                    if 130 <= x0 < 342
                    and not COURSE_CODE_RE.fullmatch(w.strip())
                    and not CREDIT_INFO_RE.search(w)
                ]
                raw_name = clean_spaces(" ".join(name_words))
                raw_name = re.sub(r"^\([^)]+\)\s*", "", raw_name).strip()
                vi_name = re.sub(r"\([^)]*\).*$", "", raw_name).strip() or synthetic_title

                sem_val: int | None = None
                if sem_col_x:
                    y_hi = min(ay + 14, next_ay - 6, stop_y - 1)
                    exact_sem_hits: list[tuple[float, int]] = []
                    for yk in sorted_ys:
                        if not (ay - 6 <= yk <= y_hi):
                            continue
                        for x0, x1, w in y_lines.get(yk, []):
                            if x0 < sem_left_bound:
                                continue
                            ws = w.strip()
                            if not (ws.isdigit() or ws.lower() in ("x", "✓")):
                                continue
                            xc = (x0 + x1) / 2.0
                            best_sem = min(sem_col_x.items(), key=lambda kv: abs(kv[1] - xc))
                            if abs(best_sem[1] - xc) <= col_tol:
                                exact_sem_hits.append((abs(yk - ay), best_sem[0]))
                    if exact_sem_hits:
                        exact_sem_hits.sort()
                        sem_val = exact_sem_hits[0][1]

                items.append({
                    "courseId": cid,
                    "semester": sem_val,
                    "block": current_block,
                    "subBlock": current_sub_block,
                    "mandatory": not current_elective,
                    "requiredBlockCredits": block_quotas.get(current_block),
                    "fallbackNameVi": vi_name,
                    "fallbackCreditInfo": ci_str,
                    "fallbackCredits": tc_val if not cid.startswith(("PE", "MIL")) else (1.0 if cid.startswith("PE") else 0.0),
                })

            started_schedule = True
            if hit_hard_stop:
                break
    finally:
        doc.close()

    return items, block_quotas


def parse_pdf_explicit_semester_col(
    pdf_path: Path,
    *,
    max_semesters: int = 10,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse 5-to-7 column QĐ PDF tables that have an explicit 'Kỳ học' column."""
    doc = fitz.open(pdf_path)
    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}
    seen_codes: set[str] = set()
    current_block = "Giáo dục đại cương"
    current_sub_block = ""
    current_elective = False
    pe_tc_counter = 0

    try:
        for pno in range(len(doc)):
            pg = doc[pno]
            txt = pg.get_text("text")
            if pno >= 4 and ("kỳ học\nsemester" in txt.lower() or ("course id" in txt.lower() and "mã hp" in txt.lower())):
                if items:
                    break
            if "chương trình tích hợp" in txt.lower() and items:
                break

            try:
                tbls = pg.find_tables().tables
            except Exception:
                tbls = []

            for tbl in tbls:
                rows = tbl.extract()
                if not rows:
                    continue
                hdr_idx = 0
                for ri, cand in enumerate(rows[:4]):
                    cand_low = [clean_spaces(str(c or "")).lower() for c in cand]
                    if any("mã" in h or "course id" in h for h in cand_low) and any("kỳ" in h or "semester" in h or "khối lượng" in h or "workload" in h for h in cand_low):
                        hdr_idx = ri
                        break
                hdr = [clean_spaces(str(c or "")).lower() for c in rows[hdr_idx]]
                code_col = next((i for i, h in enumerate(hdr) if "mã" in h or "course id" in h), 0)
                name_col = next((i for i, h in enumerate(hdr) if "tên" in h or "name" in h or "title" in h), 1)
                sem_col = next((i for i, h in enumerate(hdr) if "kỳ" in h or "semester" in h), 2)
                ci_col = next((i for i, h in enumerate(hdr) if "thời lượng" in h or "workload" in h or "khối lượng" in h), len(hdr) - 1)
                tc_col = next((i for i, h in enumerate(hdr) if "tín chỉ" in h or "credits" == h or "credit" == h), sem_col + 1)

                for r in rows[hdr_idx + 1:]:
                    row_vals = [clean_spaces(str(c or "")) for c in r]
                    joined = clean_spaces(" ".join(row_vals))
                    if not joined:
                        continue
                    raw_code = row_vals[code_col] if code_col < len(row_vals) else ""
                    raw_code_compact = re.sub(r"\s+", "", raw_code)
                    cid = find_course_code(raw_code_compact) or find_course_code(raw_code) or find_course_code(joined)

                    if not cid:
                        if re.search(r"pe\s*x{2,4}", raw_code, re.I):
                            pe_tc_counter += 1
                            ci_raw = row_vals[ci_col] if ci_col < len(row_vals) else "0(0-2-0-2)"
                            ci_str, tc_val = extract_credit_info(ci_raw or joined)
                            items.append({
                                "courseId": f"PE-TC{pe_tc_counter}",
                                "semester": None,
                                "block": "Giáo dục thể chất",
                                "subBlock": "",
                                "mandatory": False,
                                "requiredBlockCredits": 5,
                                "fallbackNameVi": row_vals[name_col] if name_col < len(row_vals) else "Tự chọn Thể dục",
                                "fallbackCreditInfo": ci_str or "1(0-0-2-0)",
                                "fallbackCredits": 1.0,
                            })
                            continue

                        main_b, sub_b, req_tc, is_el = canonicalize_block_name(joined)
                        if main_b == "__SUB_ELECTIVE__":
                            current_elective = True
                            current_sub_block = sub_b
                        elif main_b == "__SUB_MANDATORY__":
                            current_elective = False
                            current_sub_block = ""
                        elif len(joined) > 4:
                            current_block = main_b
                            current_sub_block = sub_b
                            current_elective = is_el
                            if req_tc:
                                block_quotas[main_b] = req_tc
                        continue

                    if cid in seen_codes:
                        continue
                    seen_codes.add(cid)

                    sem_raw = row_vals[sem_col] if sem_col < len(row_vals) else ""
                    sem_m = re.search(r"\b(\d{1,2})\b", sem_raw)
                    sem_val = int(sem_m.group(1)) if sem_m and 1 <= int(sem_m.group(1)) <= max_semesters else None

                    name_raw = row_vals[name_col] if name_col < len(row_vals) else ""
                    vi_name = re.sub(r"\([^)]*\).*$", "", name_raw).strip() or cid

                    ci_raw = row_vals[ci_col] if ci_col < len(row_vals) else joined
                    ci_str, tc_val = extract_credit_info(ci_raw or joined)
                    if tc_val == 0 and tc_col < len(row_vals):
                        m_tc = re.search(r"(\d+(?:\.\d+)?)", row_vals[tc_col])
                        if m_tc:
                            tc_val = float(m_tc.group(1))

                    items.append({
                        "courseId": cid,
                        "semester": sem_val,
                        "block": current_block,
                        "subBlock": current_sub_block,
                        "mandatory": not current_elective,
                        "requiredBlockCredits": block_quotas.get(current_block),
                        "fallbackNameVi": vi_name,
                        "fallbackCreditInfo": ci_str,
                        "fallbackCredits": tc_val,
                    })
    finally:
        doc.close()

    return items, block_quotas


# =====================================================================
# DOCLING EXTRACTION & STRUCTURED TABLE PARSERS
# =====================================================================

def extract_pdf_with_docling(
    pdf_path: Path,
    *,
    use_ocr: bool = False,
    page_range: tuple[int, int] | None = None,
    cache_dir: Path = DOCLING_CACHE_DIR,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """Extract PDF tables & markdown using Docling (cached under data/harvested/docling_cache/)."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file = cache_dir / f"{pdf_path.stem}.json"
    if cache_file.exists() and not force_refresh:
        return json.loads(cache_file.read_text(encoding="utf-8"))

    hf_cache = ROOT / ".cache" / "hf"
    hf_cache.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("HF_HOME", str(hf_cache))
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")

    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions, TableFormerMode
    from docling.document_converter import DocumentConverter, PdfFormatOption

    if use_ocr not in _DOCLING_CONVERTERS:
        opts = PdfPipelineOptions()
        opts.do_ocr = use_ocr
        opts.do_table_structure = True
        opts.table_structure_options.mode = TableFormerMode.ACCURATE
        _DOCLING_CONVERTERS[use_ocr] = DocumentConverter(
            format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=opts)}
        )

    conv = _DOCLING_CONVERTERS[use_ocr]
    kwargs = {"page_range": page_range} if page_range else {}
    res = conv.convert(str(pdf_path), **kwargs)
    doc = res.document

    tables_out: list[dict[str, Any]] = []
    for ti, tbl in enumerate(doc.tables):
        grid = tbl.data.grid
        rows = [[cell.text.strip() for cell in row] for row in grid]
        prov_pages = sorted({p.page_no for p in (tbl.prov or [])})
        tables_out.append({
            "index": ti,
            "pages": prov_pages,
            "numRows": len(rows),
            "numCols": len(rows[0]) if rows else 0,
            "rows": rows,
        })

    payload = {
        "pdf": pdf_path.name,
        "useOcr": use_ocr,
        "tables": tables_out,
        "markdown": doc.export_to_markdown(),
    }
    cache_file.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return payload


def _parse_grid_header_sem_cols(rows: list[list[str]], max_semesters: int) -> tuple[dict[int, int], int, dict[str, int]]:
    """Detect {col_idx: sem_num} and base column indices from a Docling grid table header."""
    sem_col_map: dict[int, int] = {}
    hdr_end_row = -1
    col_roles = {"code": 1, "name": 2, "ci": 3}

    for ri, row in enumerate(rows[:4]):
        lows = [clean_spaces(c).lower() for c in row]
        for ci, h in enumerate(lows):
            if any(k in h for k in ("mã số", "mã s", "mã hp", "course id")):
                col_roles["code"] = ci
            elif any(k in h for k in ("tên học phần", "tên hqc", "tên hp", "course name", "course title")):
                col_roles["name"] = ci
            elif any(k in h for k in ("khối lượng", "khói luqng", "tín chỉ", "credit", "workload", "thời lượng")):
                if ci <= 4:
                    col_roles["ci"] = ci

        cand_map: dict[int, int] = {}
        for ci, cell in enumerate(row):
            if ci <= col_roles["ci"]:
                continue
            if re.fullmatch(r"1\s*0", cell.strip()):
                if 10 <= max_semesters:
                    cand_map[ci] = 10
                continue
            nums = [int(x) for x in re.findall(r"\b(\d{1,2})\b", cell) if 1 <= int(x) <= 12]
            if len(nums) == 1 and nums[0] <= max_semesters:
                cand_map[ci] = nums[0]

        if len(cand_map) >= 4:
            sem_col_map = cand_map
            hdr_end_row = ri

    return sem_col_map, hdr_end_row, col_roles


def _is_summary_overview_table(rows: list[list[str]]) -> bool:
    if not rows:
        return True
    first_row = " ".join(clean_spaces(c).lower() for c in rows[0])
    second_row = " ".join(clean_spaces(c).lower() for c in rows[1]) if len(rows) > 1 else ""
    hdr = f"{first_row} {second_row}"
    if any(k in hdr for k in ("khối kiến thức", "professional component")) and not any(
        k in hdr for k in ("mã số", "mã hp", "course id", "tên học phần", "course name")
    ):
        return True
    return False


def parse_docling_curriculum(
    pdf_path: Path,
    catalog: dict[str, dict[str, Any]],
    *,
    max_semesters: int = 10,
    preferred_prefixes: tuple[str, ...] = (),
    use_ocr: bool = False,
    page_range: tuple[int, int] | None = None,
    codeless: bool = False,
    stop_at_engineer: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse curriculum tables extracted by Docling (supports explicit-sem, grid-sem, and codeless PDFs)."""
    payload = extract_pdf_with_docling(
        pdf_path, use_ocr=use_ocr, page_range=page_range
    )
    tables = payload.get("tables") or []
    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}
    seen_codes: set[str] = set()

    if codeless:
        return _parse_docling_codeless_tables(
            tables, catalog, preferred_prefixes=preferred_prefixes, stop_at_engineer=stop_at_engineer
        )

    current_block = "Giáo dục đại cương"
    current_sub_block = ""
    current_elective = False

    active_layout: str | None = None
    last_sem_col_map: dict[int, int] = {}
    last_col_roles: dict[str, int] = {"code": 1, "name": 2, "ci": 3}
    explicit_cols: dict[str, int] = {"code": 0, "name": 1, "sem": 2, "tc": 3, "ci": 4}
    highest_sem_seen = 0

    for tbl in tables:
        rows: list[list[str]] = tbl.get("rows") or []
        if not rows or _is_summary_overview_table(rows):
            continue

        sem_col_map, grid_hdr_idx, grid_roles = _parse_grid_header_sem_cols(rows, max_semesters)
        start_row = 0

        if sem_col_map:
            active_layout = "grid"
            last_sem_col_map = sem_col_map
            last_col_roles = grid_roles
            start_row = grid_hdr_idx + 1
        else:
            found_explicit_hdr = False
            for ri, row in enumerate(rows[:3]):
                lows = [clean_spaces(c).lower() for c in row]
                has_code_hdr = any(
                    any(k in h for k in ("mã hp", "mã số", "course id")) for h in lows
                )
                has_sem_hdr = any(
                    any(k in h for k in ("kỳ học", "kỳ", "k hc", "k hoc", "hoc", "semester"))
                    and "tên" not in h
                    and "thời" not in h
                    and "mã" not in h
                    for h in lows
                )
                if has_code_hdr and has_sem_hdr:
                    found_explicit_hdr = True
                    active_layout = "explicit"
                    code_c = next((i for i, h in enumerate(lows) if any(k in h for k in ("mã hp", "mã số", "course id"))), 0)
                    name_c = next((i for i, h in enumerate(lows) if any(k in h for k in ("tên", "course title", "course name"))), code_c + 1)
                    sem_c = next(
                        (
                            i for i, h in enumerate(lows)
                            if i not in (code_c, name_c)
                            and any(k in h for k in ("kỳ", "k hc", "k hoc", "semester", "hoc"))
                            and "thời" not in h
                            and "tín" not in h
                        ),
                        code_c + 2,
                    )
                    ci_c = next(
                        (
                            i for i, h in enumerate(lows)
                            if any(k in h for k in ("thời lượng", "thòi", "workload", "khối lượng"))
                        ),
                        len(lows) - 1,
                    )
                    tc_c = next(
                        (
                            i for i, h in enumerate(lows)
                            if i != ci_c and any(k in h for k in ("tín chỉ", "tín ch", "credit"))
                        ),
                        sem_c + 1 if sem_c + 1 < len(lows) else -1,
                    )
                    explicit_cols = {"code": code_c, "name": name_c, "sem": sem_c, "tc": tc_c, "ci": ci_c}
                    start_row = ri + 1
                    break

            if not found_explicit_hdr and active_layout == "grid":
                num_cols = len(rows[0])
                ci_col = last_col_roles["ci"]
                n_sem_cols = num_cols - (ci_col + 1)
                if n_sem_cols >= 2:
                    table_flat = " ".join(" ".join(r) for r in rows).upper()
                    has_sem1_course = any(c in table_flat for c in ("MI1110", "MI1111", "SSH1111", "PE1014"))
                    if has_sem1_course:
                        base_sem = 1
                    elif highest_sem_seen >= 4 or any(k in table_flat for k in ("4992", "4995", "4999", "TỐT NGHIỆP", "THESIS")):
                        base_sem = max(1, min(max_semesters, 8) - n_sem_cols + 1)
                    else:
                        base_sem = 1
                    sem_col_map = {
                        ci_col + 1 + offset: base_sem + offset
                        for offset in range(n_sem_cols)
                        if base_sem + offset <= max_semesters
                    }
                    last_sem_col_map = sem_col_map

        for r in rows[start_row:]:
            row_vals = [clean_spaces(c) for c in r]
            joined = clean_spaces(" ".join(row_vals))
            if not joined:
                continue

            if stop_at_engineer and re.match(
                r"^(?:(?:II\.?\s*)?BẬC\s+THẠC\s+SĨ|BẬC\s+KỸ\s+SƯ\s*\(|II\.?\s*CHƯƠNG\s+TRÌNH\s+THẠC\s+SĨ)",
                joined,
                re.I,
            ):
                return items, block_quotas

            if re.match(r"^(?:Tổng|Tông\s+s|Total|CỘNG)", joined, re.I):
                continue

            if active_layout == "explicit":
                code_col = explicit_cols["code"]
                name_col = explicit_cols["name"]
                sem_col = explicit_cols["sem"]
                tc_col = explicit_cols["tc"]
                ci_col = explicit_cols["ci"]
                code_cell = row_vals[code_col] if code_col < len(row_vals) else ""
                codes = find_all_course_codes(code_cell)
                if not codes and len(row_vals) >= 2:
                    codes = find_all_course_codes(row_vals[0])
                if not codes:
                    # Repair single-digit OCR drop like 'ME312Q' -> 'ME3124Q' via catalog prefix + title match
                    m_ocr3 = re.search(r"\b([A-Z]{2,4})(\d{3})([EQ])\b", code_cell or row_vals[0])
                    if m_ocr3:
                        pref3, dig3, suf3 = m_ocr3.group(1), m_ocr3.group(2), m_ocr3.group(3)
                        row_ascii = norm_title_ascii(row_vals[name_col] if 0 <= name_col < len(row_vals) else joined)
                        best_c, best_score = None, 0.0
                        for cand_cid, cand_obj in catalog.items():
                            if cand_cid.startswith(f"{pref3}{dig3}") and cand_cid.endswith(suf3) and len(cand_cid) == len(pref3) + 5:
                                cand_ascii = norm_title_ascii(cand_obj.get("nameVi", ""))
                                score = difflib.SequenceMatcher(None, row_ascii, cand_ascii).ratio()
                                if score > best_score:
                                    best_score = score
                                    best_c = cand_cid
                        if best_c and best_score >= 0.55:
                            codes = [best_c]

                if not codes:
                    if re.search(r"pe\s*x{2,4}", joined, re.I):
                        continue
                    hdr_txt = row_vals[0] if row_vals[0] else joined
                    if re.match(r"^(?:sv\s|sinh\s*viên|ghi\s*chú|lưu\s*ý|note\s*:)", hdr_txt, re.I):
                        continue
                    main_b, sub_b, req_tc, is_el = canonicalize_block_name(hdr_txt)
                    if req_tc is None and 0 <= tc_col < len(row_vals) and re.fullmatch(r"\d{1,3}", row_vals[tc_col]):
                        req_tc = int(row_vals[tc_col])
                    if main_b == "__SUB_MANDATORY__":
                        current_elective = False
                        current_sub_block = ""
                    elif len(hdr_txt) > 4:
                        if re.match(r"^[ab]\.\s*", hdr_txt, re.I):
                            current_sub_block = hdr_txt[:80]
                        elif main_b in KNOWN_HUST_BLOCKS:
                            current_block = main_b
                            current_sub_block = sub_b
                            current_elective = is_el
                            if req_tc:
                                block_quotas[main_b] = req_tc
                    continue

                if "/" in code_cell and len(codes) >= 2:
                    primary = next((c for c in codes if c in catalog or c[:-1] in catalog), codes[0])
                    codes = [primary]

                sem_raw = row_vals[sem_col] if 0 <= sem_col < len(row_vals) else ""
                sem_m = re.search(r"\b(\d{1,2})\b", sem_raw)
                sem_val = int(sem_m.group(1)) if sem_m and 1 <= int(sem_m.group(1)) <= max_semesters else None
                if sem_val:
                    highest_sem_seen = max(highest_sem_seen, sem_val)

                ci_raw = row_vals[ci_col] if 0 <= ci_col < len(row_vals) else joined
                ci_str, tc_val = extract_credit_info(ci_raw or joined)
                if tc_val == 0 and 0 <= tc_col < len(row_vals):
                    m_tc = re.search(r"(\d+(?:\.\d+)?)", row_vals[tc_col])
                    if m_tc:
                        tc_val = float(m_tc.group(1))

                name_raw = row_vals[name_col] if 0 <= name_col < len(row_vals) else ""
                vi_name = re.sub(r"\([^)]*\).*$", "", name_raw).strip()

                for cid in codes:
                    if cid in seen_codes:
                        continue
                    seen_codes.add(cid)
                    items.append({
                        "courseId": cid,
                        "semester": sem_val,
                        "block": current_block,
                        "subBlock": current_sub_block,
                        "mandatory": not current_elective,
                        "requiredBlockCredits": block_quotas.get(current_block),
                        "fallbackNameVi": vi_name or cid,
                        "fallbackCreditInfo": ci_str,
                        "fallbackCredits": tc_val,
                    })

            elif active_layout == "grid":
                code_col = last_col_roles["code"]
                name_col = last_col_roles["name"]
                ci_col = last_col_roles["ci"]
                code_cell = row_vals[code_col] if code_col < len(row_vals) else ""
                codes = find_all_course_codes(code_cell)
                if not codes and code_col > 0:
                    codes = find_all_course_codes(row_vals[0])

                if not codes:
                    if re.search(r"tự chọn thể dục|elective course\s*\d|pe\s*x{2,4}", joined, re.I):
                        continue
                    if not row_vals[0] and not (len(row_vals) > 1 and row_vals[1]):
                        continue
                    # Deduplicate merged left cells (col 0..2) so split headers like BF-E19's Mathematics/Basic Sciences stay intact
                    hdr_parts: list[str] = []
                    for cell_v in row_vals[:3]:
                        if cell_v and (not hdr_parts or cell_v != hdr_parts[-1]):
                            hdr_parts.append(cell_v)
                    hdr_txt = clean_spaces(" ".join(hdr_parts)) or joined
                    if re.match(r"^(?:TT\b|Ord\b|No\.|BACHELOR(?:'S)?\s+DEGREE|BẬC CỬ NHÂN|sv\s|sinh\s*viên|ghi\s*chú|lưu\s*ý|note\s*:)", hdr_txt, re.I):
                        continue
                    main_b, sub_b, req_tc, is_el = canonicalize_block_name(hdr_txt)
                    if req_tc is None and ci_col < len(row_vals) and re.fullmatch(r"\d{1,3}", row_vals[ci_col]):
                        req_tc = int(row_vals[ci_col])
                    if main_b == "__SUB_MANDATORY__":
                        current_elective = False
                        current_sub_block = ""
                    elif main_b in KNOWN_HUST_BLOCKS:
                        current_block = main_b
                        current_sub_block = sub_b
                        current_elective = is_el
                        if req_tc:
                            block_quotas[main_b] = req_tc
                    continue

                sem_val: int | None = None
                for ci, sem_num in sorted(last_sem_col_map.items()):
                    if ci < len(row_vals):
                        val = row_vals[ci].strip()
                        if val and (re.search(r"\d", val) or val.lower() in ("x", "✓")):
                            sem_val = sem_num
                            break
                if sem_val:
                    highest_sem_seen = max(highest_sem_seen, sem_val)

                ci_raw = row_vals[ci_col] if ci_col < len(row_vals) else joined
                ci_matches = list(CREDIT_INFO_RE.finditer(ci_raw or ""))
                name_raw = row_vals[name_col] if name_col < len(row_vals) else ""
                vi_name = re.sub(r"\([^)]*\).*$", "", name_raw).strip()

                for idx_c, cid in enumerate(codes):
                    if cid in seen_codes:
                        continue
                    seen_codes.add(cid)
                    if idx_c < len(ci_matches):
                        m_ci = ci_matches[idx_c]
                        tc_v = float(m_ci.group(1))
                        ci_s = f"{int(tc_v) if tc_v == int(tc_v) else tc_v}({m_ci.group(2)}-{m_ci.group(3)}-{m_ci.group(4)}-{m_ci.group(5)})"
                    else:
                        ci_s, tc_v = extract_credit_info(ci_raw or joined)

                    if tc_v == 0 and sem_val is not None:
                        for ci_k, s_n in last_sem_col_map.items():
                            if s_n == sem_val and ci_k < len(row_vals):
                                m_sc = re.search(r"\b(\d+(?:\.\d+)?)\b", row_vals[ci_k])
                                if m_sc and float(m_sc.group(1)) <= 15:
                                    tc_v = float(m_sc.group(1))
                                break

                    items.append({
                        "courseId": cid,
                        "semester": sem_val,
                        "block": current_block,
                        "subBlock": current_sub_block,
                        "mandatory": not current_elective,
                        "requiredBlockCredits": block_quotas.get(current_block),
                        "fallbackNameVi": vi_name if len(codes) == 1 else cid,
                        "fallbackCreditInfo": ci_s,
                        "fallbackCredits": tc_v,
                    })

    return items, block_quotas


def _parse_docling_codeless_tables(
    tables: list[dict[str, Any]],
    catalog: dict[str, dict[str, Any]],
    *,
    preferred_prefixes: tuple[str, ...] = (),
    stop_at_engineer: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse codeless curriculum tables (CH-E20, MS3) from Docling output and match titles against catalog."""
    vi_lookup: dict[str, list[str]] = {}
    vi_ascii_lookup: dict[str, list[str]] = {}
    en_lookup: dict[str, list[str]] = {}

    for cid, c in catalog.items():
        nv = norm_title(c.get("nameVi", ""))
        na = norm_title_ascii(c.get("nameVi", ""))
        ne = norm_title(c.get("nameEn", ""))
        if nv:
            vi_lookup.setdefault(nv, []).append(cid)
        if na:
            vi_ascii_lookup.setdefault(na, []).append(cid)
        if ne:
            en_lookup.setdefault(ne, []).append(cid)

    def pick_best(cids: list[str]) -> str | None:
        if not cids:
            return None
        for pref in preferred_prefixes:
            for c in cids:
                if c.startswith(pref):
                    return c
        return cids[0]

    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}
    seen_cids: set[str] = set()
    seen_titles: set[str] = set()
    current_block = "Giáo dục đại cương"
    current_sub_block = ""
    current_elective = False

    for tbl in tables:
        rows = tbl.get("rows") or []
        if _is_summary_overview_table(rows):
            for r in rows[1:]:
                joined = clean_spaces(" ".join(r))
                mb, _, req_tc, _ = canonicalize_block_name(joined)
                if mb and not mb.startswith("__") and req_tc:
                    block_quotas.setdefault(mb, req_tc)
            continue

        for r in rows:
            vals = [clean_spaces(c) for c in r]
            joined = clean_spaces(" ".join(vals))
            if not joined:
                continue
            if stop_at_engineer and re.match(r"^(?:BẬC KỸ SƯ|BẬC THẠC SĨ|II\.\s*BẬC)", joined, re.I):
                return items, block_quotas

            first = vals[0] if vals else ""
            if re.match(r"^(?:TT|No\.|\(General Education\)|I\.\s*BẬC|BẬC CỬ NHÂN)", first, re.I):
                continue

            m_num_wrap = re.match(r"^(\d{1,2})\s+([IVX]+\)?)$", first)
            m_num_trail = re.search(r"\)\s*(\d{1,2})$", first)
            is_course_row = bool(re.fullmatch(r"\d{1,2}", first) or m_num_wrap or m_num_trail)
            if is_course_row:
                candidates = [v for v in vals[1:] if v and not re.fullmatch(r"\d{1,2}", v)]
                if not candidates:
                    continue
                title = max(candidates, key=len)
                if m_num_wrap and "(" in title and not title.endswith(")"):
                    title = f"{title} {m_num_wrap.group(2)}"
                    if not title.endswith(")"):
                        title += ")"
                if re.search(r"tự chọn thể dục|tự chọn trong danh mục|giáo dục thể chất [a-e]\b", title, re.I):
                    continue

                vi_part = re.sub(r"\([^)]*\)", "", title).strip()
                en_m = re.search(r"\(([^)]+)\)", title)
                en_part = en_m.group(1).strip() if en_m else ""

                cid = pick_best(vi_lookup.get(norm_title(vi_part), []))
                if not cid:
                    cid = pick_best(vi_ascii_lookup.get(norm_title_ascii(vi_part), []))
                if not cid and en_part:
                    cid = pick_best(en_lookup.get(norm_title(en_part), []))

                tkey = norm_title_ascii(vi_part or title)
                if cid and cid in seen_cids:
                    continue
                if not cid and tkey in seen_titles:
                    continue
                if cid:
                    seen_cids.add(cid)
                if tkey:
                    seen_titles.add(tkey)

                fb_credits = 0.0
                if not cid:
                    low_t = norm_title_ascii(vi_part)
                    if "do an tot nghiep" in low_t or "khoa luan" in low_t:
                        fb_credits = 6.0
                    elif "thuc tap" in low_t:
                        fb_credits = 2.0
                    elif "thi nghiem" in low_t or "thuc hanh" in low_t:
                        fb_credits = 1.0
                    else:
                        fb_credits = 2.0

                blk = current_block
                if cid and cid.startswith("PE"):
                    blk = "Giáo dục thể chất"
                elif cid and cid.startswith("MIL"):
                    blk = "Giáo dục Quốc phòng – An ninh"

                items.append({
                    "courseId": cid,
                    "semester": None,
                    "block": blk,
                    "subBlock": current_sub_block,
                    "mandatory": not current_elective,
                    "requiredBlockCredits": block_quotas.get(blk),
                    "fallbackNameVi": vi_part or title,
                    "fallbackCreditInfo": "",
                    "fallbackCredits": fb_credits,
                })
            else:
                hdr_txt = max(vals, key=len) if vals else joined
                if len(hdr_txt) < 4:
                    continue
                main_b, sub_b, req_tc, is_el = canonicalize_block_name(hdr_txt)
                if main_b == "__SUB_MANDATORY__":
                    current_elective = False
                    current_sub_block = ""
                elif main_b in KNOWN_HUST_BLOCKS:
                    current_block = main_b
                    current_sub_block = sub_b
                    current_elective = is_el
                    if req_tc:
                        block_quotas[main_b] = req_tc

    return items, block_quotas


def parse_sem_course_map(pdf_path: Path) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse SEM Course Map PDFs using Docling (all tables + markdown concentrations) with PyMuPDF fallback."""
    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}
    by_cid: dict[str, dict[str, Any]] = {}

    try:
        payload = extract_pdf_with_docling(pdf_path, use_ocr=False)
        tables = payload.get("tables") or []
        markdown_txt = payload.get("markdown") or ""
    except Exception:
        tables = []
        markdown_txt = ""

    if not tables:
        doc = fitz.open(pdf_path)
        try:
            for pg in doc:
                for ti, t in enumerate(pg.find_tables().tables):
                    rows = [[str(c or "").strip() for c in r] for r in t.extract()]
                    tables.append({"index": ti, "rows": rows})
        finally:
            doc.close()

    def add_sem_course(
        cid: str,
        semester: int | None,
        block: str,
        sub_block: str = "",
        mandatory: bool = True,
        req_credits: int | None = None,
        fb_name: str = "",
        fb_credits: float = 0.0,
        override_elective: bool = False,
    ) -> None:
        existing = by_cid.get(cid)
        if existing is not None:
            if fb_name and not existing.get("fallbackNameVi"):
                existing["fallbackNameVi"] = fb_name
            if fb_credits > 0 and not existing.get("fallbackCredits"):
                existing["fallbackCredits"] = fb_credits
            if override_elective:
                existing["mandatory"] = False
                existing["block"] = block
                if sub_block:
                    existing["subBlock"] = sub_block
                if req_credits:
                    existing["requiredBlockCredits"] = req_credits
            return
        entry = {
            "courseId": cid,
            "semester": semester,
            "block": block,
            "subBlock": sub_block,
            "mandatory": mandatory,
            "requiredBlockCredits": req_credits,
            "fallbackNameVi": fb_name,
            "fallbackCreditInfo": "",
            "fallbackCredits": fb_credits,
        }
        by_cid[cid] = entry
        items.append(entry)

    def extract_inline_meta(cell_text: str, cid: str) -> tuple[str, float]:
        """Extract Vietnamese/English title and optional (3TC) credit right after 'CID - ...' inside T0 cell."""
        m_after = re.search(rf"\b{re.escape(cid)}\s*[-–:]\s*(.+)", cell_text)
        if not m_after:
            return "", 0.0
        tail = m_after.group(1)
        # Stop at next course code or Concentration/Elective header
        m_stop = re.search(r"\s+(?:[A-Z]{2,4}\d{4}[A-Z]?\b|Tự chọn|Concentration|Electives|OR\s+[A-Z]{2,4}\d{4})", tail)
        if m_stop:
            tail = tail[:m_stop.start()]
        fb_tc = 0.0
        m_tc = re.search(r"\(\s*(\d+(?:\.\d+)?)\s*(?:TC|Credits?)?\s*(?:/Credits?)?\s*\)", tail, re.I)
        if m_tc and float(m_tc.group(1)) <= 12:
            fb_tc = float(m_tc.group(1))
        name = tail.split("/")[0].strip().rstrip(".,;- ")
        name = re.sub(r"\(\s*\d+(?:\.\d+)?\s*(?:TC|Credits?)?[^)]*\)", "", name, flags=re.I).strip()
        return name, fb_tc

    for tbl in tables:
        rows: list[list[str]] = tbl.get("rows") or []
        if not rows:
            continue

        flat_head = " ".join(clean_spaces(c).lower() for r in rows[:2] for c in r)
        is_conc_table = (
            any(k in flat_head for k in ("mã hp", "course id", "electives", "concentration", "tự chọn định hướng"))
            and not any("year 1" in clean_spaces(c).lower() for r in rows[:2] for c in r)
        )

        if is_conc_table:
            sub_headers: dict[int, str] = {}
            conc_quota: int | None = None
            for ci, cell in enumerate(rows[0]):
                c_txt = clean_spaces(cell)
                m_q = re.search(r"(\d{1,2})\s*(?:TC|Credits?|CrH|CHr)", c_txt, re.I)
                if m_q:
                    conc_quota = int(m_q.group(1))
                    block_quotas.setdefault("Tự chọn theo định hướng ứng dụng", conc_quota)
                if c_txt and not re.search(r"^(?:mã hp|course id|tên hp|course name|số tc|credit)", c_txt, re.I):
                    sub_headers[ci] = c_txt

            hdr_row_idx = next(
                (ri for ri, r in enumerate(rows[:3]) if any("mã hp" in c.lower() or "course id" in c.lower() for c in r)),
                -1,
            )
            col_pairs: list[tuple[int, int, int, str]] = []
            if hdr_row_idx >= 0:
                hdr_cells = [clean_spaces(c).lower() for c in rows[hdr_row_idx]]
                for ci, h in enumerate(hdr_cells):
                    if "mã hp" in h or "course id" in h:
                        name_c = ci + 1 if ci + 1 < len(hdr_cells) else ci
                        tc_c = next(
                            (j for j in range(ci + 1, min(len(hdr_cells), ci + 4)) if "tc" in hdr_cells[j] or "credit" in hdr_cells[j]),
                            -1,
                        )
                        sub_lbl = sub_headers.get(ci) or next(iter(sub_headers.values()), "Tự chọn định hướng")
                        sub_lbl = re.sub(r"\([^)]*\)", "", sub_lbl).strip() or "Tự chọn định hướng"
                        col_pairs.append((ci, name_c, tc_c, sub_lbl))

            for r in rows[hdr_row_idx + 1:]:
                row_vals = [clean_spaces(c) for c in r]
                if col_pairs:
                    for code_c, name_c, tc_c, sub_lbl in col_pairs:
                        if code_c >= len(row_vals):
                            continue
                        codes = find_all_course_codes(row_vals[code_c])
                        fb_name = row_vals[name_c] if name_c < len(row_vals) else ""
                        fb_name = fb_name.split("/")[0].strip()
                        fb_tc = 0.0
                        scan_cols = ([tc_c] if 0 <= tc_c < len(row_vals) else []) + [
                            j for j in range(name_c + 1, min(len(row_vals), max(tc_c, name_c + 2) + 1)) if j != tc_c
                        ]
                        for j in scan_cols:
                            cell_s = row_vals[j].strip()
                            if re.fullmatch(r"\d+(?:\.\d+)?", cell_s) and float(cell_s) <= 12:
                                fb_tc = float(cell_s)
                                break
                        for cid in codes:
                            add_sem_course(
                                cid,
                                semester=None,
                                block="Tự chọn theo định hướng ứng dụng",
                                sub_block=sub_lbl,
                                mandatory=False,
                                req_credits=conc_quota,
                                fb_name=fb_name,
                                fb_credits=fb_tc,
                                override_elective=True,
                            )
                else:
                    for cid in find_all_course_codes(" ".join(row_vals)):
                        add_sem_course(
                            cid,
                            semester=None,
                            block="Tự chọn theo định hướng ứng dụng",
                            sub_block="Tự chọn định hướng",
                            mandatory=False,
                            req_credits=conc_quota,
                        )
            continue

        last_sem_val: int | None = None
        for r in rows:
            dedup_cells: list[str] = []
            for c in r:
                txt = str(c or "").strip()
                if not txt:
                    continue
                if not dedup_cells or txt != dedup_cells[-1]:
                    dedup_cells.append(txt)
            if not dedup_cells:
                continue

            sem_val: int | None = None
            first_c = dedup_cells[0]
            m_ys = re.search(r"Year\s*(\d+)\s*Semester\s*(\d+)", first_c, re.I)
            if m_ys:
                sem_val = (int(m_ys.group(1)) - 1) * 2 + int(m_ys.group(2))
                last_sem_val = sem_val
                content_cells = dedup_cells[1:]
            elif last_sem_val is not None and re.fullmatch(r"(?:Year\s*\d+(?:\s*Semester)?|Semester\s*\d+|\d)", first_c, re.I):
                sem_val = min(8, last_sem_val + 1)
                last_sem_val = sem_val
                content_cells = dedup_cells[1:]
            else:
                content_cells = dedup_cells

            for cell_txt in content_cells:
                norm_txt = _normalize_code_text(cell_txt)
                low = norm_txt.lower()
                is_gen = any(k in low for k in ("giáo dục đại cương", "general education", "gdđc"))
                is_soft = any(k in low for k in ("bổ trợ", "complementary"))
                is_conc = any(k in low for k in ("concentration", "tự chọn định hướng", "electives"))

                if is_conc and sem_val is None:
                    m_q = re.search(r"(\d{1,2})\s*(?:TC|Credits?|CrH)", norm_txt, re.I)
                    if m_q:
                        block_quotas["Tự chọn theo định hướng ứng dụng"] = int(m_q.group(1))
                    hdr_line = clean_spaces(norm_txt.splitlines()[0])
                    sub_b = re.sub(r"\([^)]*\)", "", hdr_line).strip()
                    for cid in find_all_course_codes(norm_txt):
                        add_sem_course(
                            cid,
                            semester=None,
                            block="Tự chọn theo định hướng ứng dụng",
                            sub_block=sub_b,
                            mandatory=False,
                            req_credits=block_quotas.get("Tự chọn theo định hướng ứng dụng"),
                        )
                    continue

                if is_gen:
                    for line in norm_txt.splitlines():
                        for cid in find_all_course_codes(line):
                            blk = (
                                "Giáo dục đại cương"
                                if cid.startswith(("SSH", "MI", "PH", "IT", "FL", "EM1170"))
                                else "Cơ sở và cốt lõi ngành"
                            )
                            add_sem_course(cid, semester=sem_val, block=blk, mandatory=True)
                    continue

                if is_soft:
                    for cid in find_all_course_codes(norm_txt):
                        add_sem_course(cid, semester=sem_val, block="Kiến thức bổ trợ", mandatory=True)
                    continue

                blk = (
                    "Thực tập & Đồ án / Khóa luận tốt nghiệp"
                    if any(k in low for k in ("thực tập", "khóa luận", "thesis", "internship", "capstone"))
                    else ("Tự chọn theo định hướng ứng dụng" if is_conc else "Cơ sở và cốt lõi ngành")
                )
                for cid in find_all_course_codes(norm_txt):
                    fb_n, fb_c = extract_inline_meta(norm_txt, cid)
                    add_sem_course(
                        cid,
                        semester=sem_val,
                        block=blk,
                        mandatory=not is_conc,
                        fb_name=fb_n,
                        fb_credits=fb_c,
                    )

    if markdown_txt:
        cur_sub = "Tự chọn định hướng"
        in_conc_zone = False
        for line in markdown_txt.splitlines():
            clean_l = clean_spaces(line.lstrip("#").strip())
            low_l = clean_l.lower()
            if any(k in low_l for k in ("concentration", "tự chọn định hướng", "electives (")):
                in_conc_zone = True
                cur_sub = re.sub(r"\([^)]*\)", "", clean_l).strip() or "Tự chọn định hướng"
                m_q = re.search(r"(\d{1,2})\s*(?:TC|Credits?|CrH|CHr)", clean_l, re.I)
                if m_q:
                    block_quotas.setdefault("Tự chọn theo định hướng ứng dụng", int(m_q.group(1)))
                continue
            if not in_conc_zone:
                continue
            for cid in find_all_course_codes(clean_l):
                add_sem_course(
                    cid,
                    semester=None,
                    block="Tự chọn theo định hướng ứng dụng",
                    sub_block=cur_sub,
                    mandatory=False,
                    req_credits=block_quotas.get("Tự chọn theo định hướng ứng dụng"),
                )

    return items, block_quotas


def parse_xlsx_tsv_schedule(txt: str) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse tab-separated XLSX dump (e.g. CT_T_FL1.xlsx.json) with Semester 1..8 columns."""
    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}
    seen: set[str] = set()
    sem_col_map: dict[int, int] = {}
    current_block = "Giáo dục đại cương"
    current_sub_block = ""
    current_elective = False

    for raw_line in txt.splitlines():
        cols = raw_line.split("\t")
        if len(cols) >= 6:
            nums = [(i, int(c.strip())) for i, c in enumerate(cols) if c.strip().isdigit() and 1 <= int(c.strip()) <= 8]
            if len(nums) >= 4 and [v for _, v in nums[:4]] == [1, 2, 3, 4]:
                sem_col_map = dict(nums)
                continue

        joined = clean_spaces(" ".join(cols))
        if not joined or joined.startswith("==="):
            continue

        row_code_txt = cols[1].strip() if len(cols) > 1 else ""
        cid = find_course_code(row_code_txt)
        if not cid:
            main_b, sub_b, req_tc, is_el = canonicalize_block_name(joined)
            if main_b == "__SUB_ELECTIVE__":
                current_elective = True
                current_sub_block = sub_b
            elif main_b == "__SUB_MANDATORY__":
                current_elective = False
                current_sub_block = ""
            elif len(joined) > 4 and not joined.startswith("TT "):
                current_block = main_b
                current_sub_block = sub_b
                current_elective = is_el
                if req_tc:
                    block_quotas[main_b] = req_tc
            continue

        if cid in seen:
            continue
        seen.add(cid)

        sem_val: int | None = None
        if sem_col_map:
            for col_idx, sem_num in sem_col_map.items():
                if col_idx < len(cols) and cols[col_idx].strip():
                    sem_val = sem_num
                    break

        name_vi = clean_spaces(cols[2]) if len(cols) > 2 else ""
        vi_only = re.sub(r"\([^)]*\).*$", "", name_vi).strip()
        tc_val = 0.0
        if len(cols) > 4:
            m_tc = re.search(r"(\d+(?:\.\d+)?)", cols[4].strip())
            if m_tc:
                tc_val = float(m_tc.group(1))

        items.append({
            "courseId": cid,
            "semester": sem_val,
            "block": current_block,
            "subBlock": current_sub_block,
            "mandatory": not current_elective,
            "requiredBlockCredits": block_quotas.get(current_block),
            "fallbackNameVi": vi_only,
            "fallbackCreditInfo": "",
            "fallbackCredits": tc_val,
        })

    return items, block_quotas


def parse_simple_4col_pdf(pdf_path: Path) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse 4-column PDFs without semester columns (ME2, HE1, MS2), handling spaced codes like 'HE 4053'."""
    doc = fitz.open(pdf_path)
    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}
    seen: set[str] = set()
    current_block = "Giáo dục đại cương"
    current_sub_block = ""
    current_elective = False

    try:
        for pno in range(len(doc)):
            pg = doc[pno]
            for tbl in pg.find_tables().tables:
                rows = tbl.extract()
                for r in rows:
                    row_vals = [clean_spaces(str(c or "")) for c in r]
                    joined = clean_spaces(" ".join(row_vals))
                    if not joined or joined.startswith("TT "):
                        continue
                    cid = find_course_code(joined)
                    if not cid:
                        main_b, sub_b, req_tc, is_el = canonicalize_block_name(joined)
                        if main_b == "__SUB_ELECTIVE__":
                            current_elective = True
                            current_sub_block = sub_b
                        elif main_b == "__SUB_MANDATORY__":
                            current_elective = False
                            current_sub_block = ""
                        elif len(joined) > 4:
                            current_block = main_b
                            current_sub_block = sub_b
                            current_elective = is_el
                            if req_tc:
                                block_quotas[main_b] = req_tc
                        continue

                    if cid in seen:
                        continue
                    seen.add(cid)
                    ci_str, tc_val = extract_credit_info(joined)
                    raw_name = row_vals[2] if len(row_vals) >= 3 else ""
                    vi_name = re.sub(r"\([^)]*\).*$", "", raw_name).strip()
                    items.append({
                        "courseId": cid,
                        "semester": None,
                        "block": current_block,
                        "subBlock": current_sub_block,
                        "mandatory": not current_elective,
                        "requiredBlockCredits": block_quotas.get(current_block),
                        "fallbackNameVi": vi_name,
                        "fallbackCreditInfo": ci_str,
                        "fallbackCredits": tc_val,
                    })
    finally:
        doc.close()

    return items, block_quotas
