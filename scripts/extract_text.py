"""Extract text, document metadata, and web source links from HUST files."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import tempfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import docx
import fitz
import olefile
import openpyxl
import xlrd

SUPPORTED_EXTS = {".pdf", ".xlsx", ".xls", ".doc", ".docx"}
TARGET_SUBDIRS = ("chuong-trinh-dao-tao", "hoc-bong-kkht")
SCRIPT_DIR = Path(__file__).resolve().parent
WINRT_OCR_SCRIPT = SCRIPT_DIR / "winrt_ocr_batch.ps1"


def compute_sha256(path: Path) -> str:
    """Return hex SHA-256 digest of a file."""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def serialize_meta_value(val: Any) -> Any:
    """Convert metadata values (datetimes, bytes, etc.) into JSON-safe types."""
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, bytes):
        return val.decode("utf-8", errors="replace")
    if isinstance(val, (str, int, float, bool)):
        return val
    return str(val)


def clean_meta_dict(raw: dict[str, Any]) -> dict[str, Any]:
    """Filter out empty/None metadata entries and normalize values."""
    cleaned: dict[str, Any] = {}
    for k, v in raw.items():
        sv = serialize_meta_value(v)
        if sv is None:
            continue
        if isinstance(sv, str) and not sv.strip():
            continue
        cleaned[k] = sv.strip() if isinstance(sv, str) else sv
    return cleaned


def normalize_text(text: str) -> str:
    """Normalize line endings and collapse excessive blank lines."""
    for sep in ("\r\n", "\r", "\u2028", "\u2029", "\x85", "\x0b", "\x0c"):
        text = text.replace(sep, "\n")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def run_winrt_ocr_on_dir(img_dir: Path) -> tuple[str, dict[str, str]]:
    """Run scripts/winrt_ocr_batch.ps1 on all PNGs inside img_dir."""
    if not WINRT_OCR_SCRIPT.exists():
        raise FileNotFoundError(f"Missing WinRT OCR script: {WINRT_OCR_SCRIPT}")
    out_json = img_dir / "_ocr_result.json"
    cmd = [
        "powershell",
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        str(WINRT_OCR_SCRIPT),
        "-InputDir",
        str(img_dir),
        "-OutputJson",
        str(out_json),
    ]
    subprocess.run(cmd, check=True, capture_output=True, text=True, encoding="utf-8")
    payload = json.loads(out_json.read_text(encoding="utf-8"))
    return payload.get("language", "unknown"), payload.get("pages", {})


def ocr_pdf_pages(
    doc: fitz.Document,
    max_ocr_pages: int,
    rel_path: str,
) -> tuple[list[dict[str, Any]], str, str | None]:
    """Render scanned PDF pages to PNG and OCR them via Tesseract or WinRT OCR."""
    total_pages = len(doc)
    limit = min(total_pages, max_ocr_pages)
    dpi = 200 if total_pages <= 30 else 150
    tesseract_exe = shutil.which("tesseract")

    sections: list[dict[str, Any]] = []
    ocr_lang = "unknown"

    if tesseract_exe:
        import pytesseract
        from PIL import Image

        for idx in range(limit):
            pix = doc[idx].get_pixmap(dpi=dpi)
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            txt = normalize_text(pytesseract.image_to_string(img, lang="vie+eng"))
            sections.append({"index": idx + 1, "label": f"page_{idx + 1}", "text": txt})
        method = "pymupdf+tesseract_ocr"
        ocr_warning = None
    else:
        chunk_size = 45
        ocr_pages_map: dict[str, str] = {}
        with tempfile.TemporaryDirectory() as tmp_root:
            tmp_path = Path(tmp_root)
            for start in range(0, limit, chunk_size):
                end = min(limit, start + chunk_size)
                chunk_dir = tmp_path / f"chunk_{start}"
                chunk_dir.mkdir(parents=True, exist_ok=True)
                for idx in range(start, end):
                    pix = doc[idx].get_pixmap(dpi=dpi)
                    png_name = f"page_{idx + 1:04d}.png"
                    pix.save(str(chunk_dir / png_name))
                lang_tag, chunk_res = run_winrt_ocr_on_dir(chunk_dir)
                ocr_lang = lang_tag
                ocr_pages_map.update(chunk_res)

        for idx in range(limit):
            png_name = f"page_{idx + 1:04d}.png"
            txt = normalize_text(ocr_pages_map.get(png_name, ""))
            sections.append({"index": idx + 1, "label": f"page_{idx + 1}", "text": txt})

        method = f"pymupdf+winrt_ocr({ocr_lang})"
        is_english_doc = rel_path.endswith("ipe_specification.pdf")
        if ocr_lang.lower().startswith("en") and not is_english_doc:
            ocr_warning = (
                "Scanned PDF OCR'd with Windows en-US engine; "
                "Vietnamese diacritics may be approximate."
            )
        else:
            ocr_warning = None

    if total_pages > limit:
        extra_note = f"OCR truncated at {limit} of {total_pages} pages (--max-ocr-pages)."
        ocr_warning = f"{ocr_warning} {extra_note}".strip() if ocr_warning else extra_note

    return sections, method, ocr_warning


def extract_pdf(
    path: Path,
    rel_path: str,
    enable_ocr: bool,
    max_ocr_pages: int,
) -> dict[str, Any]:
    """Extract metadata and per-page text (with OCR fallback) from a PDF."""
    doc = fitz.open(path)
    try:
        raw_meta = dict(doc.metadata or {})
        raw_meta["page_count"] = len(doc)
        file_meta = clean_meta_dict(raw_meta)

        sections: list[dict[str, Any]] = []
        non_ws_chars = 0
        for idx, page in enumerate(doc):
            txt = normalize_text(page.get_text("text", sort=True))
            non_ws_chars += len(re.sub(r"\s+", "", txt))
            sections.append({"index": idx + 1, "label": f"page_{idx + 1}", "text": txt})

        is_scanned = non_ws_chars < 100
        method = "pymupdf"
        ocr_warning: str | None = None

        if is_scanned:
            if enable_ocr:
                sections, method, ocr_warning = ocr_pdf_pages(doc, max_ocr_pages, rel_path)
            else:
                ocr_warning = "Scanned PDF detected and --no-ocr was specified; text is empty."
    finally:
        doc.close()

    full_text = "\n\n".join(
        f"--- Page {s['index']} ---\n{s['text']}" if s["text"] else f"--- Page {s['index']} ---"
        for s in sections
    ).strip()

    return {
        "file_meta": file_meta,
        "extraction_method": method,
        "is_scanned": is_scanned,
        "ocr_warning": ocr_warning,
        "sections": sections,
        "full_text": full_text,
    }


def extract_xlsx(path: Path) -> dict[str, Any]:
    """Extract workbook properties and tab-separated rows per sheet from .xlsx."""
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    try:
        props = wb.properties
        file_meta = clean_meta_dict(
            {
                "creator": props.creator,
                "last_modified_by": props.lastModifiedBy,
                "title": props.title,
                "subject": props.subject,
                "description": props.description,
                "created": props.created,
                "modified": props.modified,
                "sheet_names": ", ".join(wb.sheetnames),
                "sheet_count": len(wb.sheetnames),
            }
        )

        sections: list[dict[str, Any]] = []
        for idx, name in enumerate(wb.sheetnames, start=1):
            ws = wb[name]
            lines: list[str] = []
            for row in ws.iter_rows(values_only=True):
                cells = [
                    str(c).replace("\r\n", " ").replace("\n", " ").strip() if c is not None else ""
                    for c in row
                ]
                while cells and cells[-1] == "":
                    cells.pop()
                if any(cells):
                    lines.append("\t".join(cells))
            if lines:
                sections.append(
                    {
                        "index": idx,
                        "label": name,
                        "text": "\n".join(lines),
                    }
                )
    finally:
        wb.close()

    full_text = "\n\n".join(
        f"=== Sheet: {s['label']} ===\n{s['text']}" for s in sections
    ).strip()

    return {
        "file_meta": file_meta,
        "extraction_method": "openpyxl",
        "is_scanned": False,
        "ocr_warning": None,
        "sections": sections,
        "full_text": full_text,
    }


def extract_xls(path: Path) -> dict[str, Any]:
    """Extract sheets from legacy .xls workbook via xlrd."""
    wb = xlrd.open_workbook(str(path))
    file_meta = clean_meta_dict(
        {
            "sheet_names": ", ".join(wb.sheet_names()),
            "sheet_count": wb.nsheets,
        }
    )
    sections: list[dict[str, Any]] = []
    for idx, name in enumerate(wb.sheet_names(), start=1):
        sh = wb.sheet_by_name(name)
        lines: list[str] = []
        for r in range(sh.nrows):
            cells = [str(sh.cell_value(r, c)).strip() for c in range(sh.ncols)]
            while cells and cells[-1] == "":
                cells.pop()
            if any(cells):
                lines.append("\t".join(cells))
        if lines:
            sections.append({"index": idx, "label": name, "text": "\n".join(lines)})

    full_text = "\n\n".join(
        f"=== Sheet: {s['label']} ===\n{s['text']}" for s in sections
    ).strip()

    return {
        "file_meta": file_meta,
        "extraction_method": "xlrd",
        "is_scanned": False,
        "ocr_warning": None,
        "sections": sections,
        "full_text": full_text,
    }


def extract_docx_file(path: Path) -> dict[str, Any]:
    """Extract core properties, paragraphs, and tables from .docx."""
    d = docx.Document(str(path))
    cp = d.core_properties
    file_meta = clean_meta_dict(
        {
            "author": cp.author,
            "last_modified_by": cp.last_modified_by,
            "title": cp.title,
            "subject": cp.subject,
            "created": cp.created,
            "modified": cp.modified,
        }
    )

    blocks: list[str] = []
    for p in d.paragraphs:
        t = p.text.strip()
        if t:
            blocks.append(t)
    for tbl in d.tables:
        for row in tbl.rows:
            cells = [c.text.replace("\n", " ").strip() for c in row.cells]
            if any(cells):
                blocks.append("\t".join(cells))

    full_text = normalize_text("\n".join(blocks))
    return {
        "file_meta": file_meta,
        "extraction_method": "python-docx",
        "is_scanned": False,
        "ocr_warning": None,
        "sections": [{"index": 1, "label": "document", "text": full_text}],
        "full_text": full_text,
    }


def extract_doc_olefile(path: Path) -> tuple[dict[str, Any], str]:
    """Extract OLE metadata and MS-DOC text via FIB/Clx piece table."""
    with olefile.OleFileIO(str(path)) as ole:
        om = ole.get_metadata()
        file_meta = clean_meta_dict(
            {
                "title": om.title,
                "subject": om.subject,
                "author": om.author,
                "last_saved_by": om.last_saved_by,
                "create_time": om.create_time,
                "last_saved_time": om.last_saved_time,
                "creating_application": om.creating_application,
                "num_pages": om.num_pages,
                "num_words": om.num_words,
            }
        )

        wdoc = ole.openstream("WordDocument").read()
        flags = struct.unpack_from("<H", wdoc, 0x000A)[0]
        tbl_name = "1Table" if (flags & 0x0200) else "0Table"
        fc_clx, lcb_clx = struct.unpack_from("<II", wdoc, 0x01A2)
        tbl = ole.openstream(tbl_name).read()
        clx = tbl[fc_clx : fc_clx + lcb_clx]

        pos = 0
        while pos < len(clx) and clx[pos] == 0x01:
            cb = struct.unpack_from("<H", clx, pos + 1)[0]
            pos += 3 + cb

        if pos >= len(clx) or clx[pos] != 0x02:
            raise ValueError("PlcPcd (0x02) not found in MS-DOC Clx stream")

        lcb = struct.unpack_from("<I", clx, pos + 1)[0]
        plc = clx[pos + 5 : pos + 5 + lcb]
        n = (lcb - 4) // 12
        cps = [struct.unpack_from("<I", plc, i * 4)[0] for i in range(n + 1)]
        pcds_off = (n + 1) * 4

        pieces: list[str] = []
        for i in range(n):
            fc_raw = struct.unpack_from("<I", plc, pcds_off + i * 8 + 2)[0]
            char_cnt = cps[i + 1] - cps[i]
            if fc_raw & 0x40000000:
                fc = (fc_raw & ~0x40000000) // 2
                pieces.append(wdoc[fc : fc + char_cnt].decode("cp1252", errors="replace"))
            else:
                fc = fc_raw
                pieces.append(wdoc[fc : fc + char_cnt * 2].decode("utf-16le", errors="replace"))

    raw = "".join(pieces)
    raw = raw.replace("\r\n", "\n").replace("\r", "\n").replace("\x0b", "\n").replace("\x0c", "\n")
    raw = raw.replace("\x07\x07", "\n").replace("\x07", "\t").replace("\xa0", " ")
    cleaned_chars = [c for c in raw if c in ("\n", "\t") or ord(c) >= 32]
    text = normalize_text("".join(cleaned_chars))
    return file_meta, text


def extract_doc_word_com(path: Path) -> str:
    """Fallback .doc extractor using headless Word COM automation."""
    ps = r"""
$ErrorActionPreference = 'Stop'
$word = $null
$doc = $null
try {
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.DisplayAlerts = 0
    $doc = $word.Documents.Open($env:DOC_PATH, $false, $true)
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Write-Output $doc.Content.Text
} finally {
    if ($null -ne $doc) { $doc.Close($false); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) }
    if ($null -ne $word) { $word.Quit(); [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
}
"""
    env = dict(os.environ, DOC_PATH=str(path))
    out = subprocess.check_output(
        ["powershell", "-NoProfile", "-Command", ps],
        text=True,
        encoding="utf-8",
        env=env,
    )
    out = out.replace("\x07\x07", "\n").replace("\x07", "\t")
    cleaned = "".join(c for c in out if c in ("\n", "\t") or ord(c) >= 32)
    return normalize_text(cleaned)


def extract_doc(path: Path) -> dict[str, Any]:
    """Extract metadata and text from legacy .doc via olefile with Word COM fallback."""
    file_meta: dict[str, Any] = {}
    method = "olefile_msdoc"
    try:
        file_meta, text = extract_doc_olefile(path)
        if len(re.sub(r"\s+", "", text)) < 20:
            raise ValueError("olefile returned insufficient text")
    except Exception:
        text = extract_doc_word_com(path)
        method = "word_com"

    return {
        "file_meta": file_meta,
        "extraction_method": method,
        "is_scanned": False,
        "ocr_warning": None,
        "sections": [{"index": 1, "label": "document", "text": text}],
        "full_text": text,
    }


def extract_single_file(
    path: Path,
    rel_path: str,
    enable_ocr: bool,
    max_ocr_pages: int,
) -> dict[str, Any]:
    """Dispatch extraction based on file extension."""
    ext = path.suffix.lower()
    if ext == ".pdf":
        return extract_pdf(path, rel_path, enable_ocr=enable_ocr, max_ocr_pages=max_ocr_pages)
    if ext == ".xlsx":
        return extract_xlsx(path)
    if ext == ".xls":
        return extract_xls(path)
    if ext == ".docx":
        return extract_docx_file(path)
    if ext == ".doc":
        return extract_doc(path)
    raise ValueError(f"Unsupported file extension: {ext}")


def discover_files(data_dir: Path) -> list[Path]:
    """Recursively discover supported files in curriculum and scholarship folders."""
    files: list[Path] = []
    for sub in TARGET_SUBDIRS:
        sub_path = data_dir / sub
        if not sub_path.exists():
            continue
        for p in sub_path.rglob("*"):
            if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS:
                files.append(p)
    return sorted(files, key=lambda p: p.relative_to(data_dir).as_posix())


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract text and metadata from HUST data files.")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=Path(r"e:\Web_career\porfolioProject\hust-helper\data"),
        help="Root data directory containing chuong-trinh-dao-tao and hoc-bong-kkht.",
    )
    parser.add_argument(
        "--metadata-file",
        type=Path,
        default=Path(r"e:\Web_career\porfolioProject\hust-helper\data\sources_metadata.json"),
        help="Path to sources_metadata.json containing web links and domain metadata.",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path(r"e:\Web_career\porfolioProject\hust-helper\data\extracted"),
        help="Directory where extracted JSON, corpus.jsonl, and index.json will be written.",
    )
    parser.add_argument(
        "--no-ocr",
        action="store_true",
        help="Disable OCR fallback on scanned PDFs.",
    )
    parser.add_argument(
        "--max-ocr-pages",
        type=int,
        default=250,
        help="Maximum number of pages to OCR per scanned PDF (default: 250).",
    )
    args = parser.parse_args()

    data_dir: Path = args.data_dir.resolve()
    output_dir: Path = args.output_dir.resolve()
    files_out_dir = output_dir / "files"
    files_out_dir.mkdir(parents=True, exist_ok=True)

    sources_meta: dict[str, dict[str, Any]] = {}
    if args.metadata_file.exists():
        sources_meta = json.loads(args.metadata_file.read_text(encoding="utf-8"))

    source_files = discover_files(data_dir)
    corpus_path = output_dir / "corpus.jsonl"
    index_path = output_dir / "index.json"

    succeeded = 0
    failed = 0
    total_chars = 0
    total_words = 0
    by_category: Counter[str] = Counter()
    by_method: Counter[str] = Counter()
    index_records: list[dict[str, Any]] = []

    with corpus_path.open("w", encoding="utf-8") as corpus_f:
        for path in source_files:
            rel_path = path.relative_to(data_dir).as_posix()
            parts = rel_path.split("/")
            default_cat = parts[0] if len(parts) > 0 else ""
            default_school = parts[1] if default_cat == "chuong-trinh-dao-tao" and len(parts) > 2 else "ctsv"

            src = sources_meta.get(rel_path, {})
            category = src.get("category", default_cat)
            school_or_unit = src.get("school_or_unit", default_school)
            school_name = src.get("school_name", "")
            title = src.get("title", path.stem)
            cohort_or_term = src.get("cohort_or_term", "")
            downloaded_at = src.get("downloaded_at", "")
            web_links = {
                "direct_file_url": src.get("direct_file_url", ""),
                "source_page_url": src.get("source_page_url", ""),
            }
            original_filename = src.get("original_filename", path.name)
            mime_type = src.get("mime_type", "")

            size_bytes = path.stat().st_size
            sha256 = compute_sha256(path)
            extracted_at = datetime.now(timezone.utc).isoformat()

            per_file_out = files_out_dir / f"{rel_path}.json"
            per_file_out.parent.mkdir(parents=True, exist_ok=True)
            extracted_rel = per_file_out.relative_to(output_dir).as_posix()

            try:
                res = extract_single_file(
                    path,
                    rel_path=rel_path,
                    enable_ocr=not args.no_ocr,
                    max_ocr_pages=args.max_ocr_pages,
                )
                full_text: str = res["full_text"]
                char_count = len(full_text)
                word_count = len(full_text.split()) if full_text else 0

                record = {
                    "relative_path": rel_path,
                    "filename": path.name,
                    "original_filename": original_filename,
                    "extension": path.suffix.lower(),
                    "mime_type": mime_type,
                    "size_bytes": size_bytes,
                    "sha256": sha256,
                    "category": category,
                    "school_or_unit": school_or_unit,
                    "school_name": school_name,
                    "title": title,
                    "cohort_or_term": cohort_or_term,
                    "downloaded_at": downloaded_at,
                    "extracted_at": extracted_at,
                    "web_links": web_links,
                    "file_meta": res["file_meta"],
                    "extraction_method": res["extraction_method"],
                    "is_scanned": res["is_scanned"],
                    "ocr_warning": res["ocr_warning"],
                    "section_count": len(res["sections"]),
                    "char_count": char_count,
                    "word_count": word_count,
                    "sections": res["sections"],
                    "full_text": full_text,
                }

                per_file_out.write_text(
                    json.dumps(record, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )

                corpus_record = {k: v for k, v in record.items() if k != "sections"}
                corpus_f.write(json.dumps(corpus_record, ensure_ascii=False) + "\n")

                succeeded += 1
                total_chars += char_count
                total_words += word_count
                by_category[category] += 1
                by_method[res["extraction_method"]] += 1

                index_records.append(
                    {
                        "relative_path": rel_path,
                        "extracted_json_path": extracted_rel,
                        "status": "ok",
                        "filename": path.name,
                        "original_filename": original_filename,
                        "extension": path.suffix.lower(),
                        "size_bytes": size_bytes,
                        "sha256": sha256,
                        "category": category,
                        "school_or_unit": school_or_unit,
                        "school_name": school_name,
                        "title": title,
                        "cohort_or_term": cohort_or_term,
                        "web_links": web_links,
                        "file_meta": res["file_meta"],
                        "extraction_method": res["extraction_method"],
                        "is_scanned": res["is_scanned"],
                        "ocr_warning": res["ocr_warning"],
                        "section_count": len(res["sections"]),
                        "char_count": char_count,
                        "word_count": word_count,
                        "text_preview": full_text[:300],
                    }
                )
                print(
                    f"[OK] {rel_path} | {res['extraction_method']} | "
                    f"sections={len(res['sections'])} chars={char_count}"
                )
            except Exception as exc:
                failed += 1
                index_records.append(
                    {
                        "relative_path": rel_path,
                        "extracted_json_path": None,
                        "status": "error",
                        "error": str(exc),
                        "filename": path.name,
                        "original_filename": original_filename,
                        "extension": path.suffix.lower(),
                        "size_bytes": size_bytes,
                        "sha256": sha256,
                        "category": category,
                        "school_or_unit": school_or_unit,
                        "web_links": web_links,
                    }
                )
                print(f"[ERR] {rel_path}: {exc}")

    index_payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "data_dir": str(data_dir),
        "output_dir": str(output_dir),
        "summary": {
            "total_files": len(source_files),
            "succeeded": succeeded,
            "failed": failed,
            "total_chars": total_chars,
            "total_words": total_words,
            "by_category": dict(by_category),
            "by_extraction_method": dict(by_method),
        },
        "files": index_records,
    }
    index_path.write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"\nDone: total={len(source_files)} succeeded={succeeded} failed={failed} "
        f"total_chars={total_chars} total_words={total_words}"
    )


if __name__ == "__main__":
    main()
