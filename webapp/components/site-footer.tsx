import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="space-y-1">
          <p className="font-semibold text-slate-700">
            HUST Helper — Cổng tra cứu Chương trình Đào tạo & Học phí Bách Khoa
          </p>
          <p>
            Dữ liệu chuẩn hóa từ QĐ{" "}
            <span className="font-medium text-slate-700">12006/QĐ-ĐHBK</span>{" "}
            (2026–2027), QĐ{" "}
            <span className="font-medium text-slate-700">10232/QĐ-ĐHBK</span>{" "}
            (2025–2026),{" "}
            <a
              href="https://ts.hust.edu.vn"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#c8102e]"
            >
              ts.hust.edu.vn
            </a>{" "}
            và{" "}
            <a
              href="https://student.hust.edu.vn"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[#c8102e]"
            >
              student.hust.edu.vn
            </a>
            .
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <Link href="/" className="hover:text-[#c8102e]">
            Danh mục 77 ngành
          </Link>
          <Link href="/hoc-bong" className="hover:text-[#c8102e]">
            Điểm chuẩn Học bổng KKHT
          </Link>
          <Link href="/about" className="hover:text-[#c8102e]">
            Giới thiệu &amp; Đóng góp
          </Link>
        </div>
      </div>
    </footer>
  );
}
