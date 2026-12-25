import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cacheLife } from "next/cache";
import { ArrowLeft, Calculator, CalendarClock, KanbanSquare } from "lucide-react";
import { RoadmapPlanner } from "@/components/roadmap-planner";
import { buildRoadmapData } from "@/lib/calculators/roadmap";
import {
  getCourseRoadmapMeta,
  getProgramCurriculum,
  getProgramsMaster,
  getProgramSummaryByCode,
} from "@/lib/data/hust-data";
import { TIER_META } from "@/lib/formatters";

export async function generateStaticParams() {
  const master = await getProgramsMaster();
  return master.programs.map((p) => ({
    code: p.programCode,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const summary = await getProgramSummaryByCode(code);
  if (!summary) {
    return {
      title: "Không tìm thấy chương trình đào tạo",
    };
  }
  return {
    title: `Sắp xếp lộ trình ${summary.programCode} — ${summary.nameVi}`,
    description: `Sơ đồ đào tạo tương tác, sắp xếp học kỳ cá nhân, tính GPA/CPA hệ 4, TCHP và sao lưu dữ liệu cho ngành ${summary.nameVi} (${summary.programCode}) ĐHBK Hà Nội.`,
  };
}

export default function RoadmapPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<RoadmapSkeleton />}>
      <RoadmapResolver params={params} />
    </Suspense>
  );
}

async function RoadmapResolver({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <RoadmapContent code={code} />;
}

function RoadmapSkeleton() {
  return (
    <div className="mx-auto max-w-[1600px] space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <div className="h-6 w-64 animate-pulse rounded-lg bg-slate-200" />
      <div className="h-36 animate-pulse rounded-2xl bg-slate-200" />
      <div className="flex gap-4 overflow-hidden">
        {[1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="h-96 w-[272px] shrink-0 animate-pulse rounded-xl bg-slate-200"
          />
        ))}
      </div>
    </div>
  );
}

async function RoadmapContent({ code }: { code: string }) {
  "use cache";
  cacheLife("max");

  const [summary, curriculum] = await Promise.all([
    getProgramSummaryByCode(code),
    getProgramCurriculum(code),
  ]);

  if (!summary || !curriculum) {
    notFound();
  }

  const { tiers, nodes, edges } = buildRoadmapData(curriculum);
  const courseIds = nodes
    .map((n) => n.courseId)
    .filter((id): id is string => Boolean(id));
  const courseMeta = await getCourseRoadmapMeta(courseIds);
  const tierInfo = TIER_META[curriculum.programTier];

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 px-4 pt-5 pb-16 sm:px-6 lg:px-8">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <nav
            aria-label="Đường dẫn"
            className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500"
          >
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-slate-700 ring-1 ring-slate-200 transition-colors hover:text-[#c8102e]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Tất cả ngành</span>
            </Link>
            <span>/</span>
            <Link
              href={`/nganh/${curriculum.programCode}`}
              className="font-mono font-bold text-slate-700 hover:text-[#c8102e]"
            >
              {curriculum.programCode}
            </Link>
            <span>/</span>
            <span className="font-semibold text-[#c8102e]">
              Sắp xếp lộ trình cá nhân
            </span>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-2.5 py-1 font-mono text-xs font-bold text-white shadow-xs">
              <KanbanSquare className="h-3.5 w-3.5" />
              {curriculum.programCode}
            </span>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              Lộ trình cá nhân — {curriculum.nameVi}
            </h1>
            <span
              className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${tierInfo.badgeClass}`}
            >
              {tierInfo.shortLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <Link
            href={`/thoi-khoa-bieu?program=${curriculum.programCode}`}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#c8102e] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#9e0b22]"
          >
            <CalendarClock className="h-4 w-4" />
            <span>Xếp TKB từ lộ trình này</span>
          </Link>
          <Link
            href={`/nganh/${curriculum.programCode}`}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-[#c8102e] hover:bg-rose-50 hover:text-[#c8102e]"
          >
            <Calculator className="h-4 w-4" />
            <span>Bảng học phần &amp; Tính học phí</span>
          </Link>
        </div>
      </div>

      {/* Interactive Roadmap Board */}
      <RoadmapPlanner
        curriculum={curriculum}
        tiers={tiers}
        nodes={nodes}
        edges={edges}
        courseMeta={courseMeta}
      />
    </div>
  );
}
