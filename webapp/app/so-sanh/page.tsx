import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { GitCompareArrows } from "lucide-react";
import { ProgramCompareView } from "@/components/program-compare-view";
import { getProgramsMaster } from "@/lib/data/hust-data";

export const metadata: Metadata = {
  title: "So sánh 2 / 3 ngành học — HUST Helper",
  description:
    "So sánh trực quan 2 hoặc 3 chương trình đào tạo Đại học Bách khoa Hà Nội theo học kỳ hoặc nhóm môn, kèm tổng quan học phí, tín chỉ, STEM và độ trùng lặp học phần.",
};

export default function CompareProgramsPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#c8102e] ring-1 ring-rose-200/80">
          <GitCompareArrows className="h-3.5 w-3.5" />
          <span>Công cụ So sánh CTĐT</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          So sánh 2 / 3 Ngành học Bách Khoa Hà Nội
        </h1>
        <p className="text-sm text-slate-600">
          Đối chiếu song song thông tin tổng quan (học phí, tín chỉ, STEM, môn
          chung) và chi tiết chương trình đào tạo theo{" "}
          <strong className="text-slate-800">từng học kỳ</strong> hoặc{" "}
          <strong className="text-slate-800">nhóm môn học</strong>.
        </p>
      </header>

      <Suspense fallback={<CompareSkeleton />}>
        <CompareContent />
      </Suspense>
    </div>
  );
}

function CompareSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-36 animate-pulse rounded-2xl bg-slate-200" />
      <div className="h-72 animate-pulse rounded-2xl bg-slate-200" />
      <div className="h-56 animate-pulse rounded-2xl bg-slate-200" />
    </div>
  );
}

async function CompareContent() {
  "use cache";
  cacheLife("max");

  const master = await getProgramsMaster();
  return <ProgramCompareView programs={master.programs} />;
}
