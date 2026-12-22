"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calculator, Search, SlidersHorizontal } from "lucide-react";
import { computeTchpFromHours } from "@/lib/calculators/tuition";
import {
  formatAnnualTuitionRange,
  formatVnd,
  normalizeVietnameseSearch,
  SCHOOL_LABELS,
  TIER_META,
} from "@/lib/formatters";
import { TuitionFormulaTooltip } from "@/components/tuition-formula-tooltip";
import type { ProgramSummary, ProgramTier, SchoolCode } from "@/types/hust";

interface TuitionComparisonTableProps {
  programs: ProgramSummary[];
}

const SPECIAL_TYPES = [
  { id: "normal", label: "Học phần lý thuyết / bài tập / TN thường" },
  { id: "courseProject", label: "Đồ án môn học (×2,0 TCHT)" },
  { id: "graduationThesis", label: "Đồ án / Khóa luận tốt nghiệp (×2,5 TCHT)" },
  { id: "internship", label: "Thực tập kỹ thuật (×2,0 TCHT)" },
  { id: "graduationInternship", label: "Thực tập tốt nghiệp (×2,5 TCHT)" },
  { id: "specializedLab", label: "Thí nghiệm chuyên ngành (×3,0 TCHT)" },
  { id: "physicalEducation", label: "Giáo dục thể chất (cố định 1,5 TCHP)" },
] as const;

type SpecialCourseType = (typeof SPECIAL_TYPES)[number]["id"];

export function TuitionComparisonTable({
  programs,
}: TuitionComparisonTableProps) {
  // Interactive TCHP Sandbox State
  const [sandboxCredits, setSandboxCredits] = useState(4);
  const [sandboxLt, setSandboxLt] = useState(3);
  const [sandboxBt, setSandboxBt] = useState(1);
  const [sandboxTn, setSandboxTn] = useState(1);
  const [sandboxType, setSandboxType] = useState<SpecialCourseType>("normal");
  const [sandboxUnitPrice, setSandboxUnitPrice] = useState(700_000);

  // Comparison Table State
  const [search, setSearch] = useState("");
  const [schoolFilter, setSchoolFilter] = useState<SchoolCode | "all">("all");
  const [tierFilter, setTierFilter] = useState<ProgramTier | "all">("all");
  const [targetTchpPerSemester, setTargetTchpPerSemester] = useState(24);
  const [sortDir, setSortDir] = useState<"asc" | "desc" | "code">("asc");

  const deferredSearch = useDeferredValue(search);

  const sandboxResult = useMemo(
    () =>
      computeTchpFromHours({
        credits: sandboxCredits,
        lt: sandboxLt,
        bt: sandboxBt,
        tn: sandboxTn,
        specialType: sandboxType,
      }),
    [sandboxCredits, sandboxLt, sandboxBt, sandboxTn, sandboxType]
  );

  const filteredPrograms = useMemo(() => {
    const q = normalizeVietnameseSearch(deferredSearch);
    const list = programs.filter((p) => {
      if (schoolFilter !== "all" && p.schoolCode !== schoolFilter) return false;
      if (tierFilter !== "all" && p.programTier !== tierFilter) return false;
      if (!q) return true;
      const haystack = normalizeVietnameseSearch(
        `${p.programCode} ${p.nameVi} ${p.schoolName}`
      );
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortDir === "code") {
        return a.programCode.localeCompare(b.programCode, "vi");
      }
      const priceA =
        a.tuition.billingMode === "semester_flat"
          ? a.tuition.semesterMaxVnd
          : a.tuition.unitPricePerTchp2026Vnd;
      const priceB =
        b.tuition.billingMode === "semester_flat"
          ? b.tuition.semesterMaxVnd
          : b.tuition.unitPricePerTchp2026Vnd;
      return sortDir === "asc" ? priceA - priceB : priceB - priceA;
    });
  }, [programs, deferredSearch, schoolFilter, tierFilter, sortDir]);

  return (
    <div className="space-y-8">
      {/* TCHP Sandbox Calculator */}
      <section
        aria-label="Công cụ tính nhanh Tín chỉ học phí (TCHP)"
        className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2 lg:max-w-md">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#c8102e]">
              <Calculator className="h-3.5 w-3.5" />
              <span>Thử nghiệm quy đổi Phụ lục II QĐ 12006</span>
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Tính nhanh số TCHP từ thời lượng môn học
            </h2>
            <p className="text-sm text-slate-600">
              Ở Bách khoa Hà Nội, học phí nhân theo <strong>TCHP</strong>{" "}
              (không phải TCHT). Mỗi giờ thí nghiệm/thực hành được tính{" "}
              <strong>1,5 lần</strong> giờ lý thuyết/bài tập.
            </p>
            <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
              <p className="font-semibold text-slate-800">
                Công thức chuẩn: TCHT (LT - BT - TN - Tự học)
              </p>
              <p>
                • Môn thường:{" "}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[#c8102e] ring-1 ring-slate-200">
                  TCHP = LT×1,0 + BT×1,0 + TN×1,5
                </code>
              </p>
              <p>
                • Ví dụ môn <code>IT1110</code>: <code>4(3-1-1-8)</code> →{" "}
                <code>3 + 1 + 1×1,5 = 5,5 TCHP</code>
              </p>
            </div>
          </div>

          <div className="flex-1 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Loại học phần
                </label>
                <select
                  value={sandboxType}
                  onChange={(e) =>
                    setSandboxType(e.target.value as SpecialCourseType)
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-[#c8102e] focus:outline-none"
                >
                  {SPECIAL_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              {sandboxType === "normal" ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Số tiết Lý thuyết (LT)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={sandboxLt}
                      onChange={(e) => setSandboxLt(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Số tiết Bài tập (BT)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={sandboxBt}
                      onChange={(e) => setSandboxBt(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Số tiết Thí nghiệm / TH (TN)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      value={sandboxTn}
                      onChange={(e) => setSandboxTn(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Số TCHT của học phần
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    step={0.5}
                    value={sandboxCredits}
                    onChange={(e) =>
                      setSandboxCredits(Number(e.target.value) || 0)
                    }
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Đơn giá tham khảo (VNĐ/TCHP)
                </label>
                <select
                  value={sandboxUnitPrice}
                  onChange={(e) => setSandboxUnitPrice(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800"
                >
                  <option value={620000}>620.000 ₫ (Chuẩn nhóm C)</option>
                  <option value={680000}>680.000 ₫ (Chuẩn nhóm B)</option>
                  <option value={700000}>700.000 ₫ (Chuẩn nhóm A / Tài năng)</option>
                  <option value={750000}>750.000 ₫ (ĐC hệ đặc biệt / PFIEV / FL2)</option>
                  <option value={800000}>800.000 ₫ (ELITECH chuẩn / IT-EP)</option>
                  <option value={850000}>850.000 ₫ (ME-E1)</option>
                  <option value={900000}>900.000 ₫ (IT-E7 / EE-E8)</option>
                  <option value={950000}>950.000 ₫ (IT-E6 HEDSPI / LUH / GINP)</option>
                  <option value={1020000}>1.020.000 ₫ (IT-E10 / EM-E14)</option>
                </select>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2 rounded-xl bg-slate-900 p-4 text-white sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs text-slate-300">
                  {sandboxResult.formulaText}
                </p>
                <p className="mt-0.5 tabular-nums text-lg font-bold">
                  Kết quả: {sandboxResult.tchp} TCHP
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-xs text-rose-200">Học phí môn ước tính</p>
                <p className="tabular-nums text-xl font-bold text-rose-300">
                  {formatVnd(sandboxResult.tchp * sandboxUnitPrice)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Comparison Table of 77 Programs */}
      <section
        aria-label="Bảng so sánh đơn giá và học phí 77 ngành"
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Bảng so sánh đơn giá &amp; ước tính học phí 77 chương trình
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Kéo thanh trượt số TCHP/kỳ để so sánh nhanh chi phí học kỳ giữa các
              chương trình đào tạo (theo QĐ 12006/QĐ-ĐHBK).
            </p>
          </div>

          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 px-4 py-3 lg:min-w-80">
            <div className="flex items-center justify-between text-xs font-semibold text-[#9e0b22]">
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Số TCHP giả định / học kỳ:
              </span>
              <span className="tabular-nums text-sm font-bold">
                {targetTchpPerSemester} TCHP
              </span>
            </div>
            <input
              type="range"
              min={12}
              max={36}
              step={1}
              value={targetTchpPerSemester}
              onChange={(e) => setTargetTchpPerSemester(Number(e.target.value))}
              aria-label="Số TCHP đăng ký mỗi học kỳ"
              className="mt-2 w-full accent-[#c8102e]"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>12 TCHP (ít môn)</span>
              <span>24 TCHP (trung bình)</span>
              <span>36 TCHP (nặng)</span>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Lọc mã ngành hoặc tên chương trình..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-3 pl-9 text-sm focus:border-[#c8102e] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={schoolFilter}
            onChange={(e) =>
              setSchoolFilter(e.target.value as SchoolCode | "all")
            }
            aria-label="Lọc theo Trường/Khoa"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">Tất cả 10 Trường/Khoa</option>
            {(Object.keys(SCHOOL_LABELS) as SchoolCode[]).map((code) => (
              <option key={code} value={code}>
                {SCHOOL_LABELS[code].short} — {SCHOOL_LABELS[code].full}
              </option>
            ))}
          </select>

          <select
            value={tierFilter}
            onChange={(e) =>
              setTierFilter(e.target.value as ProgramTier | "all")
            }
            aria-label="Lọc theo hệ đào tạo"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">Tất cả hệ đào tạo</option>
            {(Object.keys(TIER_META) as ProgramTier[]).map((tier) => (
              <option key={tier} value={tier}>
                {TIER_META[tier].label}
              </option>
            ))}
          </select>

          <select
            value={sortDir}
            onChange={(e) =>
              setSortDir(e.target.value as "asc" | "desc" | "code")
            }
            aria-label="Sắp xếp bảng giá"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
          >
            <option value="asc">Đơn giá thấp → cao</option>
            <option value="desc">Đơn giá cao → thấp</option>
            <option value="code">Mã ngành A → Z</option>
          </select>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Bảng mức học phí các ngành Bách Khoa"
          className="hust-table-wrapper max-h-[70vh] rounded-2xl border border-slate-200"
        >
          <table className="hust-table hust-table-responsive text-left text-xs sm:text-sm">
            <thead className="bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="border-b border-slate-200 px-4 py-3">Mã</th>
                <th className="border-b border-slate-200 px-4 py-3">
                  Ngành / CTĐT
                </th>
                <th className="border-b border-slate-200 px-4 py-3">Hệ</th>
                <th className="border-b border-slate-200 px-4 py-3 text-right">
                  Đơn giá/TCHP
                </th>
                <th className="border-b border-slate-200 px-4 py-3 text-right">
                  Ước tính {targetTchpPerSemester} TCHP/kỳ
                </th>
                <th className="border-b border-slate-200 px-4 py-3 text-right">
                  Công bố / năm
                </th>
                <th className="border-b border-slate-200 px-4 py-3 text-right">
                  CTĐT
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPrograms.map((p) => {
                const tierInfo = TIER_META[p.programTier];
                const isFlat = p.tuition.billingMode === "semester_flat";
                const simulatedSemesterVnd = isFlat
                  ? p.tuition.semesterMaxVnd
                  : p.tuition.unitPricePerTchp2026Vnd * targetTchpPerSemester +
                    Math.round(p.tuition.partnerFeePerYearVnd / 2);

                return (
                  <tr key={p.programCode} className="hover:bg-slate-50">
                    <td
                      data-label="Mã ngành"
                      className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-[#c8102e]"
                    >
                      {p.programCode}
                    </td>
                    <td data-label="Ngành / CTĐT" className="px-4 py-3">
                      <Link
                        href={`/nganh/${encodeURIComponent(p.programCode)}`}
                        className="font-semibold text-slate-900 hover:text-[#c8102e]"
                      >
                        {p.nameVi}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {SCHOOL_LABELS[p.schoolCode]?.short} — {p.schoolName}
                      </div>
                    </td>
                    <td data-label="Hệ đào tạo" className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${tierInfo.badgeClass}`}
                      >
                        {tierInfo.shortLabel}
                      </span>
                    </td>
                    <td
                      data-label="Đơn giá 2026–2027"
                      className="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                    >
                      {isFlat ? (
                        <span className="text-xs font-semibold text-rose-700">
                          Trọn gói theo kỳ
                        </span>
                      ) : (
                        <div>
                          <span className="font-semibold text-slate-900">
                            {formatVnd(p.tuition.unitPricePerTchp2026Vnd)}
                          </span>
                          {p.tuition.generalEdUnitPricePerTchp2026Vnd !==
                            p.tuition.unitPricePerTchp2026Vnd && (
                            <div className="text-[11px] text-slate-500">
                              ĐC:{" "}
                              {formatVnd(
                                p.tuition.generalEdUnitPricePerTchp2026Vnd
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td
                      data-label={`Ước tính ${targetTchpPerSemester} TCHP/kỳ`}
                      className="whitespace-nowrap px-4 py-3 text-right tabular-nums font-bold text-[#c8102e]"
                    >
                      <TuitionFormulaTooltip
                        align="right"
                        payload={{
                          kind: "program",
                          programCode: p.programCode,
                          programName: p.nameVi,
                          tuition: p.tuition,
                        }}
                      >
                        <span className="underline decoration-rose-200 decoration-dotted underline-offset-4">
                          {isFlat
                            ? `${formatVnd(p.tuition.semesterMinVnd)} – ${formatVnd(p.tuition.semesterMaxVnd)}`
                            : formatVnd(simulatedSemesterVnd)}
                        </span>
                      </TuitionFormulaTooltip>
                    </td>
                    <td
                      data-label="Mức công bố / năm"
                      className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-600"
                    >
                      <TuitionFormulaTooltip
                        align="right"
                        payload={{
                          kind: "program",
                          programCode: p.programCode,
                          programName: p.nameVi,
                          tuition: p.tuition,
                        }}
                      >
                        <span>
                          {formatAnnualTuitionRange(
                            p.tuition.yearlyMinVnd,
                            p.tuition.yearlyMaxVnd
                          )}
                        </span>
                      </TuitionFormulaTooltip>
                    </td>
                    <td data-label="Chi tiết" className="px-4 py-3 text-right">
                      <Link
                        href={`/nganh/${encodeURIComponent(p.programCode)}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-[#c8102e] hover:text-white"
                      >
                        <span>Xem môn</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
