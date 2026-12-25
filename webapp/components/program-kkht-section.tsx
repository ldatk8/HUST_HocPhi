"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Award } from "lucide-react";
import { KkhtTrendChart } from "@/components/kkht-trend-chart";
import { buildMajorStudySemesterSeries } from "@/lib/calculators/scholarship";
import type { ProgramKkhtBundle } from "@/types/hust";

interface ProgramKkhtSectionProps {
  bundle: ProgramKkhtBundle;
}

export function ProgramKkhtSection({ bundle }: ProgramKkhtSectionProps) {
  const initialSem = useMemo(() => {
    const probe = buildMajorStudySemesterSeries(
      {
        byMajorAndCohort: bundle.byCohort,
        cutoffs2020: bundle.cutoffs2020,
      },
      { programCode: bundle.program.programCode, studySemester: 1 }
    );
    return probe.availableStudySemesters[0] ?? 1;
  }, [bundle]);

  const [studySemester, setStudySemester] = useState<number>(initialSem);

  const series = useMemo(
    () =>
      buildMajorStudySemesterSeries(
        {
          byMajorAndCohort: bundle.byCohort,
          cutoffs2020: bundle.cutoffs2020,
        },
        {
          programCode: bundle.program.programCode,
          studySemester,
        }
      ),
    [bundle, studySemester]
  );

  const activeStudySem = series.availableStudySemesters.includes(studySemester)
    ? studySemester
    : series.availableStudySemesters[0] ?? 1;

  return (
    <section
      id="hoc-bong-kkht"
      className="scroll-mt-20 space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
            <Award className="h-3.5 w-3.5" />
            <span>Lịch sử Học bổng KKHT (ẩn danh)</span>
          </div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            Điểm chuẩn KKHT ngành {bundle.program.programCode} theo từng Kỳ học
            (Kỳ 1 → Kỳ 9)
          </h2>
          <p className="text-xs text-slate-600 sm:text-sm">
            Chọn đúng kỳ học bạn đang quan tâm để so sánh điểm chuẩn A / B / C
            giữa các khóa qua từng học kỳ chính thức.
          </p>
        </div>

        <Link
          href={`/hoc-bong?program=${encodeURIComponent(bundle.program.programCode)}&ky=${activeStudySem}`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#c8102e] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#9e0b22]"
        >
          <span>Mở phân tích &amp; mô phỏng KKHT</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <KkhtTrendChart
        points={series.points}
        availableStudySemesters={series.availableStudySemesters}
        selectedStudySemester={activeStudySem}
        onSelectStudySemester={setStudySemester}
        title={`Điểm chuẩn Kỳ ${activeStudySem} — ${bundle.program.programCode}`}
        subtitle={`${bundle.program.majorDisplayName} · So sánh điểm chuẩn A / B / C giữa các khóa cùng học Kỳ ${activeStudySem}`}
        compact
      />
    </section>
  );
}
