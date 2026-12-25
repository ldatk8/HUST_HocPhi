import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarClock } from "lucide-react";
import { TimetablePlanner } from "@/components/timetable-planner";
import {
  getCoursesCatalogMinimal,
  getProgramsMaster,
  getTimetableIndex,
} from "@/lib/data/hust-data";

export const metadata: Metadata = {
  title: "Xếp Thời Khóa Biểu — HUST Helper",
  description:
    "Công cụ xếp thời khóa biểu ĐH Bách khoa Hà Nội trực quan: có sẵn TKB kỳ 2026.2, nạp môn tự động từ CTĐT & lộ trình cá nhân, kiểm tra trùng lịch theo tuần chẵn/lẻ, gợi ý TKB tự động và copy mã lớp ĐKHP.",
};

export default function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ program?: string }>;
}) {
  return (
    <div className="mx-auto max-w-[1600px] space-y-5 px-4 pt-5 pb-16 sm:px-6 lg:px-8">
      <header className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-2.5 py-1 text-xs font-bold text-white shadow-xs">
            <CalendarClock className="h-3.5 w-3.5" />
            <span>Xếp TKB</span>
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Xếp Thời Khóa Biểu Thông Minh — HUST
          </h1>
        </div>
        <p className="max-w-3xl text-xs leading-relaxed text-slate-600 sm:text-sm">
          Tích hợp sẵn TKB kỳ 2026.2 (hoặc tải file <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">.csv</code> kỳ mới).
          Tự động nạp môn từ <strong>lộ trình cá nhân đã lưu trên trình duyệt</strong>, kiểm tra trùng lịch chính xác theo từng tuần chẵn/lẻ, hỗ trợ tự thêm môn ngoài dữ liệu và gợi ý TKB không trùng.
        </p>
      </header>

      <Suspense fallback={<TimetableSkeleton />}>
        <TimetableLoader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function TimetableLoader({
  searchParams,
}: {
  searchParams: Promise<{ program?: string }>;
}) {
  const [params, master, catalogCourses, timetableIndex] = await Promise.all([
    searchParams,
    getProgramsMaster(),
    getCoursesCatalogMinimal(),
    getTimetableIndex(),
  ]);

  return (
    <TimetablePlanner
      programs={master.programs}
      catalogCourses={catalogCourses}
      initialMeta={timetableIndex.meta}
      initialProgramCode={params.program}
    />
  );
}

function TimetableSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-24 animate-pulse rounded-2xl bg-slate-200" />
      <div className="h-20 animate-pulse rounded-2xl bg-slate-200" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="h-96 animate-pulse rounded-2xl bg-slate-200 lg:col-span-4" />
        <div className="h-[540px] animate-pulse rounded-2xl bg-slate-200 lg:col-span-8" />
      </div>
    </div>
  );
}
