"""Precision layout-aware parsers for all HUST curriculum formats (PDF grid, PDF explicit-sem, SEM CourseMap, XLSX, HTML)."""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Any

import fitz

COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,4}\d{4}[A-Z]?)\b")
COURSE_CODE_SPACE_RE = re.compile(r"\b([A-Z]{2,4})\s+(\d{4}[A-Z]?)\b")
CREDIT_INFO_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\)"
)


def clean_spaces(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip()


def norm_title(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "").lower()
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^0-9a-zà-ỹ\s]", " ", s)
    return " ".join(s.split())


def extract_credit_info(text: str) -> tuple[str, float]:
    m = CREDIT_INFO_RE.search(text or "")
    if m:
        tc = float(m.group(1))
        ci = f"{int(tc) if tc == int(tc) else tc}({m.group(2)}-{m.group(3)}-{m.group(4)}-{m.group(5)})"
        return ci, tc
    # Handle multiline hyphen split like "3(0-0-6-\n12)"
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
    # Extract credits like "(5TC)", "13", "32", "10TC", "(Chọn 6 tín chỉ)"
    req_tc: int | None = None
    m_tc = re.search(r"(\d{1,3})\s*(?:TC|Tín chỉ|Credits?)\b", txt, re.I)
    if m_tc:
        req_tc = int(m_tc.group(1))
    else:
        m_end = re.search(r"\b(\d{1,3})\s*$", txt)
        if m_end and 1 <= int(m_end.group(1)) <= 180:
            req_tc = int(m_end.group(1))

    # Strip trailing English translation & credit suffix for clean display
    clean = re.sub(r"\([^)]*\)", "", txt).strip()
    clean = re.sub(r"\s+\d{1,3}\s*(?:TC|Tín chỉ|Credits?)?\s*$", "", clean, flags=re.I).strip()
    lower = txt.lower()

    if any(k in lower for k in ("mô đun", "mô-đun", "module", "định hướng", "concentration", "selective", "elective")):
        return "Tự chọn theo định hướng ứng dụng", clean or txt, req_tc, True
    if "bắt buộc" in lower and "kiến thức" not in lower and "compulsory specialized" not in lower:
        return "__SUB_MANDATORY__", clean or "Bắt buộc", req_tc, False

    if "lý luận chính trị" in lower or "pháp luật đại cương" in lower or "political theory" in lower:
        return "Lý luận chính trị & Pháp luật đại cương", "", req_tc, False
    if "thể chất" in lower or "gd tc" in lower or "gdtc" in lower or "physical education" in lower:
        return "Giáo dục thể chất", "", req_tc or 5, False
    if "quốc phòng" in lower or "gdqp" in lower or "military" in lower or "civil service" in lower:
        return "Giáo dục Quốc phòng – An ninh", "", 0, False
    if "tiếng anh" in lower or "ngoại ngữ" in lower or "tiếng nhật" in lower or "tiếng pháp" in lower or "english" in lower or "french" in lower or "japanese" in lower:
        return "Ngoại ngữ", "", req_tc, "mô đun" in lower or "chọn" in lower or "elective" in lower
    if "toán và khoa học cơ bản" in lower or "khoa học cơ bản" in lower or "mathematics and basic" in lower or "math and sciences" in lower:
        return "Toán và Khoa học cơ bản", "", req_tc, False
    if "bổ trợ" in lower or "soft skill" in lower or "complementary" in lower:
        return "Kiến thức bổ trợ", "", req_tc, False
    if "cơ sở và cốt lõi" in lower or "cốt lõi ngành" in lower or "cơ sở ngành" in lower or "basic and core" in lower:
        return "Cơ sở và cốt lõi ngành", "", req_tc, False
    if "thực tập" in lower or "internship" in lower:
        return "Thực tập & Đồ án / Khóa luận tốt nghiệp", clean, req_tc, False
    if "đồ án tốt nghiệp" in lower or "khóa luận" in lower or "tốt nghiệp" in lower or "bachelor thesis" in lower or "graduation" in lower:
        return "Thực tập & Đồ án / Khóa luận tốt nghiệp", clean, req_tc, False
    if "chuyên ngành" in lower or "giáo dục chuyên nghiệp" in lower or "specialized" in lower:
        return clean or "Giáo dục chuyên nghiệp", "", req_tc, False
    return clean, "", req_tc, False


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
        # Merge adjacent bands within +-4pt
        band: list[tuple[float, float, str]] = []
        for dy in (-4, 0, 4):
            band.extend(y_bands.get(yk + dy, []))
        band.sort(key=lambda t: t[0])
        # Deduplicate close positions
        vals: list[tuple[int, float]] = []
        for x0, x1, ws in band:
            num = int(ws)
            xc = (x0 + x1) / 2.0
            if not vals or abs(xc - vals[-1][1]) > 4:
                vals.append((num, xc))

        # Check longest contiguous prefix [1, 2, 3, ...]
        seq: dict[int, float] = {}
        expected = 1
        for num, xc in vals:
            if num == expected:
                seq[num] = xc
                expected += 1
        if len(seq) >= 4 and len(seq) > best_score:
            # Verify monotonically increasing x and roughly uniform spacing
            xs = list(seq.values())
            diffs = [xs[i + 1] - xs[i] for i in range(len(xs) - 1)]
            if min(diffs) >= 8 and max(diffs) <= 60:
                best_score = len(seq)
                best_map = seq
    return best_map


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

            # Stop once Course Outlines or Program Change Log begins (after schedule started)
            if started_schedule and stop_at_outlines:
                if re.search(
                    r"(?m)^\s*(?:4\.?\s+mô tả tóm tắt|5\.?\s+quá trình cập nhật|course outlines|mô tả tóm tắt học phần|chương trình kỹ sư\s*\(|chương trình tích hợp bậc thạc sĩ)",
                    page_low,
                ):
                    break
                # Also stop on prose course-outline pages (e.g. MS5 where headings lack section 4 prefix)
                if (
                    ("mục tiêu:" in page_low or "mô tả học phần:" in page_low)
                    and ("học phần tiên quyết" in page_low or "pre-courses" in page_low)
                ):
                    break

            # Detect semester column coordinates on this page or reuse from previous page
            detected = _detect_semester_columns(pg)
            if detected:
                sem_col_x = {k: v for k, v in detected.items() if k <= max_semesters}
                started_schedule = True

            if not sem_col_x:
                # Also look ahead to skip front-matter / TOC / CLO pages
                if not (
                    any(k in page_low for k in ("kế hoạch học tập", "standard schedule", "kỳ học", "semester", "mã số"))
                    and re.search(r"\b[A-Z]{2,4}\d{4}[A-Z]?\b", page_txt)
                ):
                    continue
                if re.search(r"mục lục|content\)|\.{6,}", page_low):
                    continue

            # Compute horizontal threshold for schedule grid area vs course description area
            xs_sorted = sorted(sem_col_x.values()) if sem_col_x else []
            sem_left_bound = (xs_sorted[0] - 12) if xs_sorted else 390.0
            col_tol = (
                max(8.0, min(14.0, (xs_sorted[-1] - xs_sorted[0]) / max(1, (len(xs_sorted) - 1) * 1.9)))
                if len(xs_sorted) >= 2
                else 11.0
            )

            words = pg.get_text("words")
            # Group words into visual lines (y0 bucket = 4pt)
            y_lines: dict[int, list[tuple[float, float, str]]] = {}
            for x0, y0, x1, y1, w, *_ in words:
                # Ignore footer page numbers at bottom edge (y > 775 on A4 842pt)
                if y0 > 770 or y0 < 45:
                    continue
                yk = round(y0 / 4) * 4
                y_lines.setdefault(yk, []).append((x0, x1, w))

            sorted_ys = sorted(y_lines.keys())

            # Detect section/master cutoff y on this page
            stop_y = 9999
            for yk in sorted_ys:
                row_txt = clean_spaces(" ".join(w for _, _, w in sorted(y_lines[yk], key=lambda t: t[0])))
                if re.match(r"^(?:BẬC THẠC SĨ|BẬC KỸ SƯ\s*\(|II\.\s*CHƯƠNG TRÌNH THẠC SĨ|Ghi chú:?\s*\()", row_txt, re.I):
                    if "chương trình đào tạo" not in row_txt.lower() and pno > 0:
                        stop_y = yk
                        break

            # Identify course-anchor lines (lines containing COURSE_CODE or "Tự chọn thể dục")
            anchor_indices: list[int] = []
            for idx, yk in enumerate(sorted_ys):
                if yk >= stop_y:
                    break
                row_words = sorted(y_lines[yk], key=lambda t: t[0])
                left_txt = clean_spaces(" ".join(w for x0, _, w in row_words if x0 < sem_left_bound))
                if COURSE_CODE_RE.search(left_txt) or re.search(r"tự chọn thể dục\s*\d", left_txt, re.I):
                    anchor_indices.append(idx)

            # Build block header checkpoints between anchors
            def process_header_band(y_start_idx: int, y_end_idx: int) -> None:
                nonlocal current_block, current_sub_block, current_elective
                # Collect non-table header lines before each anchor
                for i in range(y_start_idx, y_end_idx):
                    yk = sorted_ys[i]
                    if yk >= stop_y:
                        break
                    rw = sorted(y_lines[yk], key=lambda t: t[0])
                    line_txt = clean_spaces(" ".join(w for _, _, w in rw))
                    low = line_txt.lower()
                    # Check nearby y (+-6pt) in credit column (340..sem_left_bound) for block quota if missing on exact y
                    right_quota_hits = []
                    for qy in (yk - 4, yk, yk + 4, yk + 8):
                        for qx0, _, qw in y_lines.get(qy, []):
                            if 340 <= qx0 < sem_left_bound and re.fullmatch(r"\d{1,3}(?:TC)?", qw.strip(), re.I):
                                right_quota_hits.append(int(re.sub(r"\D", "", qw)))
                    # Skip table headers, captions, standalone numbers, English subtitle lines
                    if not line_txt or len(line_txt) < 4:
                        continue
                    if line_txt.startswith("(") and line_txt.endswith(")"):
                        continue
                    if re.match(r"^(TT|Ord\.|MÃ SỐ|TÊN HỌC PHẦN|KHỐI|LƯỢNG|KẾ HOẠCH|CHƯƠNG TRÌNH|BẬC CỬ NHÂN|\d{1,3})$", line_txt, re.I):
                        continue
                    if COURSE_CODE_RE.search(line_txt) or CREDIT_INFO_RE.search(line_txt):
                        continue
                    # Merge multi-word block headers when recognizable (Vietnamese or English)
                    is_hdr = any(
                        kw in low
                        for kw in (
                            "lý luận chính trị",
                            "giáo dục thể chất",
                            "giáo dục quốc phòng",
                            "tiếng anh",
                            "ngoại ngữ",
                            "toán và khoa học cơ bản",
                            "cơ sở và cốt lõi",
                            "kiến thức bổ trợ",
                            "tự chọn theo định hướng",
                            "mô đun",
                            "mô-đun",
                            "thực tập",
                            "đồ án tốt nghiệp",
                            "khóa luận tốt nghiệp",
                            "bắt buộc",
                            "tự chọn",
                            "mathematics and basic",
                            "basic and core",
                            "elective module",
                            "physical education",
                            "military education",
                            "political theory",
                            "soft skill",
                            "internship",
                            "bachelor thesis",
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

            # Process each course anchor with a tight context window for wrapped title/credit/semester cells
            prev_end_idx = 0
            for pos_in_anchors, anchor_idx in enumerate(anchor_indices):
                # Find any header lines strictly between previous anchor and this anchor's top margin
                hdr_start = prev_end_idx
                process_header_band(hdr_start, anchor_idx)
                prev_end_idx = anchor_idx + 1

                ay = sorted_ys[anchor_idx]
                next_ay = (
                    sorted_ys[anchor_indices[pos_in_anchors + 1]]
                    if pos_in_anchors + 1 < len(anchor_indices)
                    else 9999
                )
                row_words = sorted(y_lines[ay], key=lambda t: t[0])
                left_words = [(x0, x1, w) for x0, x1, w in row_words if x0 < sem_left_bound]

                # Also collect immediate continuation words (+-10pt vertically if no other anchor occupies those y's)
                near_ys = [
                    sorted_ys[j]
                    for j in range(max(0, anchor_idx - 2), min(len(sorted_ys), anchor_idx + 3))
                    if j == anchor_idx
                    or (
                        abs(sorted_ys[j] - ay) <= 12
                        and j not in anchor_indices
                    )
                ]
                band_left = []
                for yk in sorted(near_ys):
                    for x0, x1, w in y_lines[yk]:
                        if x0 < sem_left_bound:
                            band_left.append((yk, x0, w))
                band_left.sort()

                # Check if code is inside anchor line cleanly
                anchor_left_txt = clean_spaces(" ".join(w for _, _, w in left_words))
                full_band_txt = clean_spaces(" ".join(w for _, _, w in band_left))

                m_cid = COURSE_CODE_RE.search(anchor_left_txt)
                cid: str | None = m_cid.group(1).upper() if m_cid else None
                synthetic_title = ""

                if not cid:
                    m_pe = re.search(r"tự chọn thể dục\s*(\d)", anchor_left_txt, re.I)
                    if m_pe:
                        pe_elective_idx = int(m_pe.group(1))
                        cid = f"PE-TC{pe_elective_idx}"
                        synthetic_title = f"Tự chọn Thể dục {pe_elective_idx}"
                    else:
                        continue

                # Determine name and creditInfo from band_left (excluding STT, CID, English parenthetical noise)
                ci_str, tc_val = extract_credit_info(full_band_txt)
                if not ci_str:
                    ci_str, tc_val = extract_credit_info(anchor_left_txt)

                # Extract Vietnamese course name between x=135..345 in near lines (where it doesn't cross another course)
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

                # Map semester from right_words safely bounded before next_ay
                sem_val: int | None = None
                if sem_col_x:
                    y_hi = min(ay + 14, next_ay - 6)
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
            # Skip duplicate English translation pages in TE3 / TE-EP or integrated Master continuation
            if pno >= 4 and ("kỳ học\nsemester" in txt.lower() or "course id" in txt.lower() and "mã hp" in txt.lower()):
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
                # Find header row within rows[:4]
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
                    compact_code = re.sub(r"\s+", "", raw_code)
                    m_cid = COURSE_CODE_RE.search(compact_code) or COURSE_CODE_RE.search(raw_code) or COURSE_CODE_RE.search(joined)

                    if not m_cid:
                        # Check for PExxxx placeholder rows vs block section headers
                        if re.search(r"pe\s*x{2,4}", raw_code, re.I):
                            pe_tc_counter += 1
                            ci_raw = row_vals[ci_col] if ci_col < len(row_vals) else "0(0-2-0-2)"
                            ci_str, tc_val = extract_credit_info(ci_raw or joined)
                            items.append({
                                "courseId": f"PE-TC{pe_tc_counter}",
                                "semester": None,
                                "block": "Giáo dục thể chất",
                                "subBlock": "",
                                "mandatory": True,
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

                    cid = m_cid.group(1).upper()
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


def parse_sem_course_map(pdf_path: Path) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Parse 1-page SEM Course Map PDFs (Year X Semester Y rows + Concentration blocks)."""
    doc = fitz.open(pdf_path)
    items: list[dict[str, Any]] = []
    block_quotas: dict[str, int] = {}
    seen: set[str] = set()

    try:
        tbls = doc[0].find_tables().tables
        rows = tbls[0].extract() if tbls else []
        for r in rows:
            cells = [str(c or "").strip() for c in r if c and str(c).strip()]
            if not cells:
                continue

            # Determine semester from first cell "Year X Semester Y"
            sem_val: int | None = None
            m_ys = re.search(r"Year\s*(\d+)\s*Semester\s*(\d+)", cells[0], re.I)
            if m_ys:
                yr = int(m_ys.group(1))
                sm = int(m_ys.group(2))
                sem_val = (yr - 1) * 2 + sm
                content_cells = cells[1:]
            else:
                content_cells = cells

            for ci, cell_txt in enumerate(content_cells):
                # Fix OCR/PDF typo "EMEM3230E" -> "EM3230E"
                normalized_txt = re.sub(r"\b([A-Z]{2})\1(\d{4}[A-Z]?)\b", r"\1\2", cell_txt)
                low = normalized_txt.lower()

                is_gen = "giáo dục đại cương" in low or "general education" in low or "gdđc" in low
                is_soft = "bổ trợ" in low or "complementary" in low
                is_conc = "concentration" in low or "tự chọn định hướng" in low

                if is_conc and sem_val is None:
                    # Concentration lists at bottom of Course Map
                    m_q = re.search(r"(\d{1,2})\s*(?:TC|Credits?)", normalized_txt, re.I)
                    if m_q:
                        block_quotas["Tự chọn theo định hướng ứng dụng"] = int(m_q.group(1))
                    header_line = clean_spaces(normalized_txt.splitlines()[0])
                    sub_b = re.sub(r"\([^)]*\)", "", header_line).strip()
                    for m_c in COURSE_CODE_RE.finditer(normalized_txt):
                        cid = m_c.group(1).upper()
                        if cid in seen:
                            continue
                        seen.add(cid)
                        items.append({
                            "courseId": cid,
                            "semester": None,
                            "block": "Tự chọn theo định hướng ứng dụng",
                            "subBlock": sub_b,
                            "mandatory": False,
                            "requiredBlockCredits": block_quotas.get("Tự chọn theo định hướng ứng dụng"),
                            "fallbackNameVi": "",
                            "fallbackCreditInfo": "",
                            "fallbackCredits": 0.0,
                        })
                    continue

                if is_gen:
                    # General ed lines contain both SSH/MI codes and sometimes mandatory Economics intro below
                    lines = normalized_txt.splitlines()
                    for line in lines:
                        line_low = line.lower()
                        blk = "Giáo dục đại cương" if ("giáo dục đại cương" in line_low or "gdđc" in line_low or re.search(r"\b(SSH|MI|PH|IT|FL|EM1170)", line)) else "Cơ sở và cốt lõi ngành"
                        for m_c in COURSE_CODE_RE.finditer(line):
                            cid = m_c.group(1).upper()
                            if cid in seen:
                                continue
                            seen.add(cid)
                            items.append({
                                "courseId": cid,
                                "semester": sem_val,
                                "block": blk,
                                "subBlock": "",
                                "mandatory": True,
                                "requiredBlockCredits": None,
                                "fallbackNameVi": "",
                                "fallbackCreditInfo": "",
                                "fallbackCredits": 0.0,
                            })
                    continue

                if is_soft:
                    for m_c in COURSE_CODE_RE.finditer(normalized_txt):
                        cid = m_c.group(1).upper()
                        if cid in seen:
                            continue
                        seen.add(cid)
                        items.append({
                            "courseId": cid,
                            "semester": sem_val,
                            "block": "Kiến thức bổ trợ",
                            "subBlock": "",
                            "mandatory": True,
                            "requiredBlockCredits": None,
                            "fallbackNameVi": "",
                            "fallbackCreditInfo": "",
                            "fallbackCredits": 0.0,
                        })
                    continue

                blk = "Thực tập & Đồ án / Khóa luận tốt nghiệp" if any(k in low for k in ("thực tập", "khóa luận", "thesis", "internship")) else "Cơ sở và cốt lõi ngành"
                for m_c in COURSE_CODE_RE.finditer(normalized_txt):
                    cid = m_c.group(1).upper()
                    if cid in seen:
                        continue
                    seen.add(cid)
                    items.append({
                        "courseId": cid,
                        "semester": sem_val,
                        "block": blk,
                        "subBlock": "",
                        "mandatory": not is_conc,
                        "requiredBlockCredits": None,
                        "fallbackNameVi": "",
                        "fallbackCreditInfo": "",
                        "fallbackCredits": 0.0,
                    })
    finally:
        doc.close()

    # Add PE / MIL standard block notes if missing from Course Map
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
            # Check semester header row
            nums = [(i, int(c.strip())) for i, c in enumerate(cols) if c.strip().isdigit() and 1 <= int(c.strip()) <= 8]
            if len(nums) >= 4 and [v for _, v in nums[:4]] == [1, 2, 3, 4]:
                sem_col_map = dict(nums)
                continue

        joined = clean_spaces(" ".join(cols))
        if not joined or joined.startswith("==="):
            continue

        # Filter out example "Mô đun 1 \t FL1100 \t Tiếng Anh I" row if duplicate header? Keep normal course rows
        row_code_txt = cols[1].strip() if len(cols) > 1 else ""
        m_cid = COURSE_CODE_RE.search(row_code_txt)
        if not m_cid:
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

        cid = m_cid.group(1).upper()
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
    """Parse 4-column PDFs without semester columns (ME2, HE1, MS2) while keeping exact blocks & creditInfo."""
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
                    m_cid = COURSE_CODE_RE.search(joined)
                    if not m_cid:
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

                    cid = m_cid.group(1).upper()
                    if cid in seen:
                        continue
                    seen.add(cid)
                    ci_str, tc_val = extract_credit_info(joined)
                    # Try name from column 2 (if 4 cols)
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
