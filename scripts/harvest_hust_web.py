"""Harvest all 68 official HUST undergraduate programs from ts.hust.edu.vn and school HTML curricula."""

from __future__ import annotations

import html as html_lib
import json
import re
import ssl
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup

ROOT = Path(r"e:\Web_career\porfolioProject\hust-helper")
OUT_DIR = ROOT / "data" / "harvested"
SSL_CTX = ssl._create_unverified_context()
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,4}\d{4}[A-Z]?)\b")
ADMISSION_CODE_RE = re.compile(r"^[A-Z]{2,5}\d{0,2}(?:-[A-Z0-9]{1,5})?$")


def fetch_html(url: str, timeout: int = 18) -> str:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout, context=SSL_CTX) as resp:
        return resp.read().decode("utf-8", errors="replace")


def clean_ws(text: str) -> str:
    return re.sub(r"\s+", " ", html_lib.unescape(text)).strip()


def extract_tables(soup: BeautifulSoup) -> list[dict[str, Any]]:
    tables_out: list[dict[str, Any]] = []
    for tbl in soup.find_all("table"):
        rows: list[list[str]] = []
        for tr in tbl.find_all("tr"):
            cells = [clean_ws(c.get_text(" ", strip=True)) for c in tr.find_all(["th", "td"])]
            if any(cells):
                rows.append(cells)
        if rows:
            heading = ""
            prev = tbl.find_previous(["h1", "h2", "h3", "h4", "h5", "p", "strong"])
            if prev:
                heading = clean_ws(prev.get_text(" ", strip=True))[:160]
            tables_out.append({"heading": heading, "rows": rows})
    return tables_out


def parse_ts_detail_page(url: str) -> dict[str, Any]:
    slug = url.rstrip("/").split("/")[-1]
    raw_html = fetch_html(url)
    soup = BeautifulSoup(raw_html, "html.parser")

    title_el = soup.select_one("h1.title, .banner-title h1, .breadcrumb li.active, title")
    title_vi = clean_ws(title_el.get_text(" ", strip=True)) if title_el else slug
    title_vi = re.sub(r"\s*\|\s*Tuyển sinh.*$", "", title_vi, flags=re.I).strip()
    if title_vi in ("Tổng quan", ""):
        bc = soup.select(".breadcrumb li, .breadcrumbs li, .page-title, title")
        for item in reversed(bc):
            t = clean_ws(item.get_text(" ", strip=True))
            if t and t not in ("Tổng quan", "Trang chủ"):
                title_vi = re.sub(r"\s*\|\s*Tuyển sinh.*$", "", t, flags=re.I).strip()
                break

    full_text = clean_ws(soup.get_text(" ", strip=True))

    admission_codes: list[str] = []
    for m in re.finditer(
        r"Mã xét tuyển\s*:\s*([A-Z0-9,\-\/\s]{2,45}?)(?:\s+Xét tuyển|\s+Chỉ tiêu|\s+Tổ hợp|\s+Điểm chuẩn|\s+Học phí|\s+Ngôn ngữ|$)",
        full_text,
    ):
        chunk = m.group(1).strip()
        for tok in re.split(r"[,;/\s]+", chunk):
            tok = tok.strip().upper()
            if ADMISSION_CODE_RE.fullmatch(tok) and tok not in admission_codes:
                admission_codes.append(tok)

    def grab_field(pattern: str) -> str:
        m = re.search(pattern, full_text)
        return clean_ws(m.group(1)) if m else ""

    language_text = grab_field(r"Ngôn ngữ đào tạo\s*:\s*(.+?)(?:\s+Mã xét tuyển|\s+Thời gian|\s+Học phí)")
    duration_text = grab_field(r"Thời gian đào tạo\s*:\s*(.+?)(?:\s+Học phí|\s+Ngôn ngữ|\s+Văn bằng)")
    tuition_text = grab_field(r"Học phí\s*:\s*(.+?)(?:\s+Học bổng|\s+Giới thiệu|\s+Tổng quan|\s+Chuẩn đầu ra|(?:\.\s+[A-ZÀ-Ỹ]))")
    if len(tuition_text) > 160:
        m_short = re.match(r"^([^.]{5,120}(?:năm|kỳ|tín chỉ|đồng))", tuition_text)
        if m_short:
            tuition_text = m_short.group(1).strip()

    tab1 = soup.select_one("#tab_1")
    tab2 = soup.select_one("#tab_2")
    tab4 = soup.select_one("#tab_4")
    depart1 = soup.select_one("#depart1")
    depart2 = soup.select_one("#depart2")

    overview_text = clean_ws(tab1.get_text(" ", strip=True)) if tab1 else ""
    curriculum_text = clean_ws(tab2.get_text(" ", strip=True)) if tab2 else ""
    career_text = clean_ws(tab4.get_text(" ", strip=True)) if tab4 else ""
    school_text = clean_ws(depart1.get_text(" ", strip=True)) if depart1 else ""
    scholarship_text = clean_ws(depart2.get_text(" ", strip=True)) if depart2 else ""

    tables = extract_tables(tab2) if tab2 else extract_tables(soup)
    codes_found = sorted(set(COURSE_CODE_RE.findall(curriculum_text + " " + overview_text)))

    doc_links = []
    for a in soup.find_all("a", href=True):
        href = urllib.parse.urljoin(url, a["href"])
        if any(ext in href.lower() for ext in [".pdf", ".doc", ".docx", ".xls", ".xlsx"]):
            doc_links.append({"text": clean_ws(a.get_text(" ", strip=True)), "url": href})

    return {
        "slug": slug,
        "url": url,
        "titleVi": title_vi,
        "admissionCodes": admission_codes,
        "languageText": language_text,
        "durationText": duration_text,
        "tuitionText": tuition_text,
        "schoolText": school_text[:500],
        "overviewText": overview_text[:3000],
        "curriculumText": curriculum_text[:8000],
        "scholarshipText": scholarship_text[:2000],
        "careerText": career_text[:1000],
        "courseCodesFound": codes_found,
        "tables": tables,
        "docLinks": doc_links,
    }


def harvest_ts_catalog() -> dict[str, Any]:
    index_url = "https://ts.hust.edu.vn/training-cate/nganh-dao-tao-dai-hoc"
    index_html = fetch_html(index_url)
    soup = BeautifulSoup(index_html, "html.parser")

    card_meta: dict[str, dict[str, str]] = {}
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if "/training-cate/nganh-dao-tao-dai-hoc/" in href:
            full = urllib.parse.urljoin(index_url, href).split("?")[0].rstrip("/")
            slug = full.split("/")[-1]
            txt = clean_ws(a.get_text(" ", strip=True))
            if slug and slug != "nganh-dao-tao-dai-hoc":
                card_meta.setdefault(slug, {"url": full, "cardText": txt})
                if len(txt) > len(card_meta[slug]["cardText"]):
                    card_meta[slug]["cardText"] = txt

    urls = sorted({v["url"] for v in card_meta.values()})
    results: list[dict[str, Any]] = []
    errors: dict[str, str] = {}

    with ThreadPoolExecutor(max_workers=10) as pool:
        futs = {pool.submit(parse_ts_detail_page, u): u for u in urls}
        for fut in as_completed(futs):
            u = futs[fut]
            try:
                item = fut.result()
                slug = item["slug"]
                item["cardText"] = card_meta.get(slug, {}).get("cardText", "")
                results.append(item)
            except Exception as exc:
                errors[u] = str(exc)

    results.sort(key=lambda x: (x["admissionCodes"][0] if x["admissionCodes"] else x["slug"]))
    return {
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "sourceIndexUrl": index_url,
        "count": len(results),
        "errors": errors,
        "programs": results,
    }


def parse_generic_curriculum_page(school_code: str, url: str, hint_code: str = "") -> dict[str, Any]:
    raw_html = fetch_html(url)
    soup = BeautifulSoup(raw_html, "html.parser")
    title = clean_ws(soup.title.get_text(" ", strip=True)) if soup.title else url
    h1 = clean_ws(soup.find("h1").get_text(" ", strip=True)) if soup.find("h1") else ""

    # Use body minus header/nav/footer so WordPress/NukeViet custom containers are never missed
    body_clone = BeautifulSoup(raw_html, "html.parser")
    for tag in body_clone.select("header, nav, footer, script, style, .navbar, .menu, #header, #footer"):
        tag.decompose()
    main = (
        body_clone.select_one("main, article, .entry-content, .post-content, .content-detail, .td-post-content, #content")
        or body_clone.body
        or body_clone
    )
    text = clean_ws(main.get_text(" ", strip=True))
    tables = extract_tables(main)
    course_codes = sorted(set(COURSE_CODE_RE.findall(main.get_text("\n", strip=True))))

    doc_links = []
    for a in main.find_all("a", href=True):
        href = urllib.parse.urljoin(url, a["href"])
        if any(ext in href.lower() for ext in [".pdf", ".doc", ".docx", ".xls", ".xlsx", "drive.google"]):
            doc_links.append({"text": clean_ws(a.get_text(" ", strip=True)), "url": href})

    return {
        "schoolCode": school_code,
        "hintCode": hint_code,
        "url": url,
        "title": title,
        "h1": h1,
        "courseCodesCount": len(course_codes),
        "courseCodes": course_codes,
        "tables": tables,
        "docLinks": doc_links,
        "textPreview": text[:6000],
    }


def discover_and_harvest_schools() -> dict[str, Any]:
    pages_to_crawl: list[tuple[str, str, str]] = []

    # 1. SEEE: all program pages + course directory
    try:
        seee_idx = fetch_html("https://seee.hust.edu.vn/vi/dao-tao/chuong-trinh/")
        sp = BeautifulSoup(seee_idx, "html.parser")
        seen_seee = set()
        for a in sp.find_all("a", href=True):
            href = urllib.parse.urljoin("https://seee.hust.edu.vn", a["href"])
            m = re.search(r"/vi/dao-tao/([a-z0-9\-]+)/?$", href)
            if m and m.group(1) not in ("chuong-trinh", "dai-hoc", "thac-si", "tien-si", "kiem-dinh"):
                if href not in seen_seee:
                    seen_seee.add(href)
                    pages_to_crawl.append(("seee", m.group(1).upper(), href))
    except Exception as exc:
        print("SEEE index error:", exc)

    # 2. SEP: all /dao-tao/khung-ctdt/*.html
    try:
        sep_idx = fetch_html("https://sep.hust.edu.vn/dao-tao/khung-ctdt")
        sp = BeautifulSoup(sep_idx, "html.parser")
        for a in sp.find_all("a", href=True):
            href = urllib.parse.urljoin("https://sep.hust.edu.vn", a["href"])
            if "/dao-tao/khung-ctdt/" in href and href.endswith(".html"):
                hc = ""
                if "vat-ly-ky-thuat" in href:
                    hc = "PH1"
                elif "hat-nhan" in href:
                    hc = "PH2"
                elif "vat-ly-y-khoa" in href:
                    hc = "PH3"
                elif "tai-nang" in href:
                    hc = "PH-TN"
                pages_to_crawl.append(("sep", hc, href))
    except Exception as exc:
        print("SEP index error:", exc)

    # 3. FAMI: all /co-van-hoc-tap/danh-muc-hoc-phan/* and undergraduate pages
    try:
        fami_idx = fetch_html("https://fami.hust.edu.vn/co-van-hoc-tap/danh-muc-hoc-phan/")
        sp = BeautifulSoup(fami_idx, "html.parser")
        for a in sp.find_all("a", href=True):
            href = urllib.parse.urljoin("https://fami.hust.edu.vn", a["href"])
            if "/danh-muc-hoc-phan/" in href and href != "https://fami.hust.edu.vn/co-van-hoc-tap/danh-muc-hoc-phan/":
                hc = ""
                if "toan-tin" in href:
                    hc = "MI1"
                elif "he-thong-thong-tin" in href:
                    hc = "MI2"
                elif "tinh-toan" in href:
                    hc = "MI-E22"
                pages_to_crawl.append(("fami", hc, href))
    except Exception as exc:
        print("FAMI index error:", exc)
    pages_to_crawl.extend([
        ("fami", "MI1", "https://fami.hust.edu.vn/co-van-hoc-tap/danh-muc-hoc-phan/ctdt-cu-nhan-toan-tin-cho-cac-khoa-tu-k70/"),
        ("fami", "MI2", "https://fami.hust.edu.vn/co-van-hoc-tap/danh-muc-hoc-phan/ctdt-cu-nhan-he-thong-thong-tin-quan-ly-cho-cac-khoa-tu-k70/"),
        ("fami", "MI-E22", "https://fami.hust.edu.vn/co-van-hoc-tap/danh-muc-hoc-phan/ctdt-cu-nhan-khoa-hoc-tinh-toan-cho-cac-he-thong-thong-minh-tu-k71/"),
        ("fami", "TROY-IT", "https://fami.hust.edu.vn/dao-tao/dao-tao-dai-hoc/chuong-trinh-dao-tao-khoa-hoc-may-tinh-dh-troy/"),
    ])

    # 4. SoICT IT-E10
    pages_to_crawl.append(("soict", "IT-E10", "https://soict.hust.edu.vn/chuong-trinh-cu-nhan-khoa-hoc-du-lieu-va-tri-tue-nhan-tao-dsai-it-e10.html"))

    # 5. SoFL FL3 & FL4
    pages_to_crawl.extend([
        ("sofl", "FL3", "https://sofl.hust.edu.vn/nganh-fl3"),
        ("sofl", "FL4", "https://sofl.hust.edu.vn/nganh-fl4"),
    ])

    # 6. SME (TE1, TE2, TE-E2)
    for idx_url in ["https://sme.hust.edu.vn/vi/dao-tao/chuong-trinh-chuan/", "https://sme.hust.edu.vn/vi/dao-tao/chuong-trinh-elitech/"]:
        try:
            sme_idx = fetch_html(idx_url)
            sp = BeautifulSoup(sme_idx, "html.parser")
            for a in sp.find_all("a", href=True):
                href = urllib.parse.urljoin("https://sme.hust.edu.vn", a["href"])
                if "/dao-tao/" in href and any(k in href.lower() for k in ["o-to", "co-khi-dong-luc"]):
                    hc = "TE-E2" if "tien-tien" in href.lower() else ("TE1" if "o-to" in href.lower() else "TE2")
                    pages_to_crawl.append(("sme", hc, href))
        except Exception:
            pass

    # 7. SMSE TX1 & SEM TROY-BA
    pages_to_crawl.extend([
        ("smse", "TX1", "https://smse.hust.edu.vn/vi/dao-tao/dao-tao-dai-hoc/chuong-trinh-ky-thuat-det-may-tx2-2.html"),
        ("sem", "TROY-BA", "https://sem.hust.edu.vn/chuong-trinh-cu-nhan-quan-tri-kinh-doanh-troy"),
    ])

    dedup: dict[str, tuple[str, str, str]] = {}
    for sc, hc, u in pages_to_crawl:
        if u not in dedup or (hc and not dedup[u][1]):
            dedup[u] = (sc, hc, u)

    pages: list[dict[str, Any]] = []
    errors: dict[str, str] = {}
    with ThreadPoolExecutor(max_workers=10) as pool:
        futs = {pool.submit(parse_generic_curriculum_page, sc, u, hc): u for sc, hc, u in dedup.values()}
        for fut in as_completed(futs):
            u = futs[fut]
            try:
                pages.append(fut.result())
            except Exception as exc:
                errors[u] = str(exc)

    pages.sort(key=lambda x: (x["schoolCode"], x["url"]))
    return {
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "count": len(pages),
        "errors": errors,
        "pages": pages,
    }


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    print("[1/2] Harvesting ts.hust.edu.vn undergraduate catalog...")
    ts_data = harvest_ts_catalog()
    (OUT_DIR / "ts_programs_raw.json").write_text(
        json.dumps(ts_data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    with_codes = sum(1 for p in ts_data["programs"] if p["admissionCodes"])
    print(f"  Saved {ts_data['count']} ts programs (with admissionCodes={with_codes}, errors={len(ts_data['errors'])})")

    print("[2/2] Harvesting school HTML curricula...")
    sch_data = discover_and_harvest_schools()
    (OUT_DIR / "school_curricula_html.json").write_text(
        json.dumps(sch_data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"  Saved {sch_data['count']} school HTML pages (errors={len(sch_data['errors'])})")


if __name__ == "__main__":
    main()
