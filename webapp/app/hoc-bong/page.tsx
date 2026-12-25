import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { Award, Calendar, ShieldCheck, Users } from "lucide-react";
import { KkhtExplorer } from "@/components/kkht-explorer";
import { getKkhtExplorerDataset } from "@/lib/data/hust-data";

export const metadata: Metadata = {
  title: "Điểm chuẩn Học bổng KKHT theo Kỳ & Năm học — HUST Helper",
  description:
    "Tra cứu biểu đồ điểm chuẩn GPA, ĐRL và mức cấp học bổng KKHT Đại học Bách khoa Hà Nội cho từng ngành qua các kỳ học và năm học (2020–2026), 100% thống kê ẩn danh.",
};

export default function ScholarshipPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <Suspense fallback={<KkhtPageSkeleton />}>
        <ScholarshipContent />
      </Suspense>
    </div>
  );
}

function KkhtPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-52 animate-pulse rounded-3xl bg-slate-200" />
      <div className="h-36 animate-pulse rounded-3xl bg-slate-200" />
      <div className="h-96 animate-pulse rounded-3xl bg-slate-200" />
    </div>
  );
}

async function ScholarshipContent() {
  "use cache";
  cacheLife("max");

  const dataset = await getKkhtExplorerDataset();
  const recipientTerms = dataset.overview.terms.filter(
    (t) => t.dataKind === "recipient_stats"
  );
  const totalAwards = recipientTerms.reduce(
    (sum, t) => sum + (t.totalAwards ?? 0),
    0
  );
  const totalCutoffRows = dataset.cutoffs2020.length;

  return (
    <>
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-rose-200/80 bg-gradient-to-br from-[#8c0b20] via-[#b80e29] to-[#c8102e] px-6 py-7 text-white shadow-lg sm:px-10 sm:py-9">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Mới cập nhật HK2 2025–2026 (1.888 suất · kèm mức tiền HB)</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl">
            Biểu đồ Điểm chuẩn Học bổng KKHT Bách Khoa Hà Nội
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-rose-100 sm:text-base">
            Theo dõi biến động điểm chuẩn GPA, ĐRL và phân bố suất học bổng Loại
            A / B / C cho từng ngành học theo{" "}
            <strong className="text-white">từng Kỳ học</strong> và{" "}
            <strong className="text-white">từng Năm học</strong>.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-rose-100">
              <Calendar className="h-3.5 w-3.5" />
              <span>Độ phủ thời gian</span>
            </div>
            <p className="mt-1 tabular-nums text-xl font-bold sm:text-2xl">
              {dataset.overview.terms.length} kỳ học
            </p>
            <p className="text-[11px] text-rose-100/90">
              4 năm học (2020–2027)
            </p>
          </div>

          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-rose-100">
              <Users className="h-3.5 w-3.5" />
              <span>Tổng suất thống kê</span>
            </div>
            <p className="mt-1 tabular-nums text-xl font-bold sm:text-2xl">
              {totalAwards.toLocaleString("vi-VN")}
            </p>
            <p className="text-[11px] text-rose-100/90">
              + {totalCutoffRows} dòng chuẩn 2020
            </p>
          </div>

          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-rose-100">
              <Award className="h-3.5 w-3.5" />
              <span>Số ngành / CTĐT</span>
            </div>
            <p className="mt-1 tabular-nums text-xl font-bold sm:text-2xl">
              {dataset.programs.length} ngành
            </p>
            <p className="text-[11px] text-rose-100/90">
              Đủ 10 Trường &amp; Khoa
            </p>
          </div>

          <div className="rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs">
            <div className="flex items-center gap-1.5 text-xs font-medium text-rose-100">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Bảo vệ quyền riêng tư</span>
            </div>
            <p className="mt-1 text-xl font-bold sm:text-2xl">100% ẩn danh</p>
            <p className="text-[11px] text-rose-100/90">
              Không lưu MSSV / Họ tên
            </p>
          </div>
        </div>
      </section>

      <KkhtExplorer dataset={dataset} />
    </>
  );
}
