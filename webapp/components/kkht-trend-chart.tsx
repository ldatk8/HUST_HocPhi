"use client";

import { useMemo, useState } from "react";
import { Activity, Info } from "lucide-react";
import {
  getEvalTermCode,
  KKHT_TIER_ORDER,
} from "@/lib/calculators/scholarship";
import { formatVnd } from "@/lib/formatters";
import type { MajorTermPoint, ScholarshipTier } from "@/types/hust";

export const TIER_CHART_STYLE: Record<
  ScholarshipTier,
  {
    label: string;
    shortLabel: string;
    color: string;
    softBg: string;
    border: string;
    text: string;
    ruleGpa: number;
    ruleDrl: number;
    multiplier: string;
  }
> = {
  A: {
    label: "Loại A (Xuất sắc)",
    shortLabel: "Loại A",
    color: "#d97706",
    softBg: "bg-amber-50",
    border: "border-amber-200",
    text: "text-amber-800",
    ruleGpa: 3.6,
    ruleDrl: 90,
    multiplier: "1.5× HP",
  },
  B: {
    label: "Loại B (Giỏi)",
    shortLabel: "Loại B",
    color: "#0284c7",
    softBg: "bg-sky-50",
    border: "border-sky-200",
    text: "text-sky-800",
    ruleGpa: 3.2,
    ruleDrl: 80,
    multiplier: "1.2× HP",
  },
  C: {
    label: "Loại C (Khá)",
    shortLabel: "Loại C",
    color: "#059669",
    softBg: "bg-emerald-50",
    border: "border-emerald-200",
    text: "text-emerald-800",
    ruleGpa: 2.5,
    ruleDrl: 65,
    multiplier: "1.0× HP",
  },
};

interface KkhtTrendChartProps {
  points: MajorTermPoint[];
  availableStudySemesters?: number[];
  selectedStudySemester?: number;
  onSelectStudySemester?: (sem: number) => void;
  visibleTiers?: ScholarshipTier[];
  onToggleTier?: (tier: ScholarshipTier) => void;
  title?: string;
  subtitle?: string;
  selectedTerm?: string | null;
  onSelectTerm?: (term: string) => void;
  compact?: boolean;
}

const GPA_MIN = 2.4;
const GPA_MAX = 4.05;
const GPA_TICKS = [2.5, 2.8, 3.0, 3.2, 3.4, 3.6, 3.8, 4.0];

const DRL_MIN = 60;
const DRL_MAX = 102;
const DRL_TICKS = [60, 70, 80, 90, 100];

function formatGpa(val: number | undefined): string {
  if (val === undefined || !Number.isFinite(val)) return "—";
  return val.toFixed(2);
}

export function KkhtTrendChart({
  points,
  availableStudySemesters,
  selectedStudySemester,
  onSelectStudySemester,
  visibleTiers,
  onToggleTier,
  title = "Biểu đồ điểm chuẩn KKHT theo từng kỳ học",
  subtitle,
  selectedTerm,
  onSelectTerm,
  compact = false,
}: KkhtTrendChartProps) {
  const [internalTiers, setInternalTiers] = useState<ScholarshipTier[]>([
    "A",
    "B",
    "C",
  ]);
  const [showDrlAxis, setShowDrlAxis] = useState(false);
  const [internalActiveTerm, setInternalActiveTerm] = useState<string | null>(
    null
  );

  const activeTiers = visibleTiers ?? internalTiers;
  const activeTerm = useMemo(() => {
    if (selectedTerm && points.some((p) => p.term === selectedTerm)) {
      return selectedTerm;
    }
    if (
      internalActiveTerm &&
      points.some((p) => p.term === internalActiveTerm)
    ) {
      return internalActiveTerm;
    }
    return points.length > 0 ? points[points.length - 1].term : null;
  }, [selectedTerm, internalActiveTerm, points]);

  const handleToggleTier = (tier: ScholarshipTier) => {
    if (onToggleTier) {
      onToggleTier(tier);
      return;
    }
    setInternalTiers((prev) => {
      if (prev.includes(tier)) {
        return prev.length > 1 ? prev.filter((t) => t !== tier) : prev;
      }
      return KKHT_TIER_ORDER.filter((t) => prev.includes(t) || t === tier);
    });
  };

  const handleSelectTerm = (term: string) => {
    setInternalActiveTerm(term);
    onSelectTerm?.(term);
  };

  // SVG dimensions
  const padLeft = 56;
  const padRight = showDrlAxis ? 56 : 28;
  const padTop = 30;
  const plotHeight = compact ? 235 : 285;
  const xAxisH = 56;
  const plotWidth = Math.max(points.length * 165, 420);
  const svgWidth = padLeft + plotWidth + padRight;
  const svgHeight = padTop + plotHeight + xAxisH;

  const getCenterX = (idx: number) => {
    if (points.length === 1) return padLeft + plotWidth / 2;
    const innerPad = 68;
    const usable = Math.max(1, plotWidth - innerPad * 2);
    return padLeft + innerPad + (idx / (points.length - 1)) * usable;
  };

  const gpaToY = (gpa: number) => {
    const clamped = Math.max(GPA_MIN, Math.min(GPA_MAX, gpa));
    const ratio = (clamped - GPA_MIN) / (GPA_MAX - GPA_MIN);
    return padTop + plotHeight - ratio * plotHeight;
  };

  const drlToY = (drl: number) => {
    const clamped = Math.max(DRL_MIN, Math.min(DRL_MAX, drl));
    const ratio = (clamped - DRL_MIN) / (DRL_MAX - DRL_MIN);
    return padTop + plotHeight - ratio * plotHeight;
  };

  const activePoint = useMemo(
    () => points.find((p) => p.term === activeTerm) ?? null,
    [points, activeTerm]
  );

  // Offset labels vertically if multiple tier dots sit very close at the same term
  const labelOffsetsByPoint = useMemo(() => {
    const map = new Map<string, Partial<Record<ScholarshipTier, number>>>();
    points.forEach((p) => {
      const entries = activeTiers
        .map((tier) => ({ tier, val: p.tiers[tier]?.cutoffGpa }))
        .filter((e): e is { tier: ScholarshipTier; val: number } => e.val !== undefined)
        .sort((a, b) => b.val - a.val); // highest GPA (smallest y) first

      const offsets: Partial<Record<ScholarshipTier, number>> = {};
      const placedY: number[] = [];
      entries.forEach((e) => {
        let yLabel = gpaToY(e.val) - 10;
        for (const py of placedY) {
          if (Math.abs(yLabel - py) < 13) {
            yLabel = py + 15;
          }
        }
        placedY.push(yLabel);
        offsets[e.tier] = yLabel;
      });
      map.set(p.term, offsets);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, activeTiers, plotHeight]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
      {/* Header & Study Semester Tabs */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 sm:text-lg">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
              {subtitle}
            </p>
          )}
        </div>

        {/* Right-axis ĐRL toggle */}
        <button
          type="button"
          onClick={() => setShowDrlAxis((prev) => !prev)}
          aria-pressed={showDrlAxis}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
            showDrlAxis
              ? "border-[#c8102e] bg-rose-50 text-[#9e0b22] shadow-xs"
              : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          <span>
            {showDrlAxis ? "Ẩn trục ĐRL (cột phải)" : "Hiện trục ĐRL (cột phải)"}
          </span>
        </button>
      </div>

      {/* Kỳ 1 .. Kỳ 9 selector strip */}
      {availableStudySemesters &&
        availableStudySemesters.length > 0 &&
        onSelectStudySemester && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-bold text-slate-500">
              Kỳ học:
            </span>
            {availableStudySemesters.map((sem) => {
              const isSelected = sem === selectedStudySemester;
              return (
                <button
                  key={sem}
                  type="button"
                  onClick={() => onSelectStudySemester(sem)}
                  aria-pressed={isSelected}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                    isSelected
                      ? "border-[#c8102e] bg-[#c8102e] text-white shadow-xs"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-[#9e0b22]"
                  }`}
                >
                  Kỳ {sem}
                </button>
              );
            })}
          </div>
        )}

      {/* Tier legend toggles */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {KKHT_TIER_ORDER.map((tier) => {
            const st = TIER_CHART_STYLE[tier];
            const active = activeTiers.includes(tier);
            return (
              <button
                key={tier}
                type="button"
                onClick={() => handleToggleTier(tier)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                  active
                    ? `${st.softBg} ${st.border} ${st.text}`
                    : "border-slate-200 bg-white text-slate-400 hover:text-slate-600"
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: active ? st.color : "#cbd5e1",
                  }}
                />
                <span>{st.label}</span>
                <span className="hidden opacity-75 sm:inline">
                  (≥{st.ruleGpa.toFixed(1)} · ≥{st.ruleDrl})
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-500">
          {showDrlAxis
            ? "Nét liền + tròn: GPA (trục trái) · Nét đứt + vuông: ĐRL sàn (trục phải)"
            : "3 đường liền thể hiện điểm chuẩn Min GPA Loại A / B / C qua các kỳ"}
        </p>
      </div>

      {points.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
          <Info className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            Chưa có dữ liệu KKHT cho kỳ học này
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Hãy chọn một kỳ khác (Kỳ 1 → Kỳ 9) ở phía trên.
          </p>
        </div>
      ) : (
        <>
          {/* Responsive SVG Chart */}
          <div className="mt-4 overflow-x-auto pb-1">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-auto w-full min-w-[440px] select-none"
              role="img"
              aria-label={title}
            >
              {/* Plot background */}
              <rect
                x={padLeft}
                y={padTop}
                width={plotWidth}
                height={plotHeight}
                rx={10}
                fill="#f8fafc"
              />

              {/* Axis titles */}
              <text
                x={padLeft - 8}
                y={padTop - 10}
                textAnchor="end"
                fontSize={10.5}
                fontWeight={700}
                fill="#334155"
              >
                GPA
              </text>
              {showDrlAxis && (
                <text
                  x={padLeft + plotWidth + 8}
                  y={padTop - 10}
                  textAnchor="start"
                  fontSize={10.5}
                  fontWeight={700}
                  fill="#9e0b22"
                >
                  ĐRL
                </text>
              )}

              {/* Left Y-axis (GPA) gridlines & labels */}
              {GPA_TICKS.map((tick) => {
                const y = gpaToY(tick);
                const isFloor = tick === 3.6 || tick === 3.2 || tick === 2.5;
                const floorColor =
                  tick === 3.6
                    ? "#f59e0b"
                    : tick === 3.2
                      ? "#0ea5e9"
                      : tick === 2.5
                        ? "#10b981"
                        : "#e2e8f0";
                return (
                  <g key={`yg-${tick}`}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={padLeft + plotWidth}
                      y2={y}
                      stroke={isFloor ? floorColor : "#e2e8f0"}
                      strokeOpacity={isFloor ? 0.55 : 1}
                      strokeWidth={isFloor ? 1.2 : 1}
                      strokeDasharray={isFloor ? "4 4" : undefined}
                    />
                    <text
                      x={padLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      fontSize={11}
                      fontWeight={isFloor ? 700 : 400}
                      fill={isFloor ? "#334155" : "#64748b"}
                    >
                      {tick.toFixed(1)}
                    </text>
                  </g>
                );
              })}

              {/* Optional Right Y-axis (ĐRL) ticks & labels */}
              {showDrlAxis &&
                DRL_TICKS.map((tick) => {
                  const y = drlToY(tick);
                  return (
                    <g key={`yd-${tick}`}>
                      <line
                        x1={padLeft + plotWidth}
                        y1={y}
                        x2={padLeft + plotWidth + 5}
                        y2={y}
                        stroke="#9e0b22"
                        strokeOpacity={0.6}
                        strokeWidth={1}
                      />
                      <text
                        x={padLeft + plotWidth + 10}
                        y={y + 4}
                        textAnchor="start"
                        fontSize={11}
                        fontWeight={tick === 90 || tick === 80 ? 700 : 400}
                        fill="#9e0b22"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

              {/* Vertical subtle guide & active highlight per term */}
              {points.map((p, idx) => {
                const cx = getCenterX(idx);
                const isActive = p.term === activeTerm;
                return (
                  <g key={`vg-${p.term}`}>
                    {isActive && (
                      <rect
                        x={cx - 46}
                        y={padTop}
                        width={92}
                        height={plotHeight}
                        rx={8}
                        fill="#c8102e"
                        fillOpacity={0.055}
                      />
                    )}
                    <line
                      x1={cx}
                      y1={padTop}
                      x2={cx}
                      y2={padTop + plotHeight}
                      stroke={isActive ? "#c8102e" : "#cbd5e1"}
                      strokeOpacity={isActive ? 0.35 : 0.45}
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                  </g>
                );
              })}

              {/* Optional ĐRL dashed lines (Right Axis) */}
              {showDrlAxis &&
                activeTiers.map((tier) => {
                  const st = TIER_CHART_STYLE[tier];
                  const segments: Array<Array<{ x: number; y: number }>> = [];
                  let seg: Array<{ x: number; y: number }> = [];
                  points.forEach((p, idx) => {
                    const tp = p.tiers[tier];
                    if (!tp) {
                      if (seg.length > 0) {
                        segments.push(seg);
                        seg = [];
                      }
                      return;
                    }
                    seg.push({ x: getCenterX(idx), y: drlToY(tp.minDrl) });
                  });
                  if (seg.length > 0) segments.push(seg);

                  return (
                    <g key={`drl-line-${tier}`} opacity={0.82}>
                      {segments.map((s, sIdx) =>
                        s.length > 1 ? (
                          <polyline
                            key={`drl-poly-${tier}-${sIdx}`}
                            fill="none"
                            stroke={st.color}
                            strokeWidth={1.8}
                            strokeDasharray="5 4"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={s.map((pt) => `${pt.x},${pt.y}`).join(" ")}
                          />
                        ) : null
                      )}
                      {points.map((p, idx) => {
                        const tp = p.tiers[tier];
                        if (!tp) return null;
                        const cx = getCenterX(idx);
                        const cy = drlToY(tp.minDrl);
                        return (
                          <g key={`drl-pt-${tier}-${p.term}`}>
                            <rect
                              x={cx - 4}
                              y={cy - 4}
                              width={8}
                              height={8}
                              rx={1.5}
                              fill="#ffffff"
                              stroke={st.color}
                              strokeWidth={1.8}
                            />
                            <text
                              x={cx + 8}
                              y={cy + 3.5}
                              fontSize={9.5}
                              fontWeight={600}
                              fill={st.color}
                            >
                              {tp.minDrl}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  );
                })}

              {/* 3 Solid GPA Lines (Left Axis) */}
              {activeTiers.map((tier) => {
                const st = TIER_CHART_STYLE[tier];
                const segments: Array<Array<{ x: number; y: number }>> = [];
                let seg: Array<{ x: number; y: number }> = [];
                points.forEach((p, idx) => {
                  const tp = p.tiers[tier];
                  if (!tp) {
                    if (seg.length > 0) {
                      segments.push(seg);
                      seg = [];
                    }
                    return;
                  }
                  seg.push({ x: getCenterX(idx), y: gpaToY(tp.cutoffGpa) });
                });
                if (seg.length > 0) segments.push(seg);

                return (
                  <g key={`gpa-line-${tier}`}>
                    {segments.map((s, sIdx) =>
                      s.length > 1 ? (
                        <polyline
                          key={`gpa-poly-${tier}-${sIdx}`}
                          fill="none"
                          stroke={st.color}
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={s.map((pt) => `${pt.x},${pt.y}`).join(" ")}
                        />
                      ) : null
                    )}

                    {points.map((p, idx) => {
                      const tp = p.tiers[tier];
                      if (!tp) return null;
                      const cx = getCenterX(idx);
                      const cy = gpaToY(tp.cutoffGpa);
                      const isActive = p.term === activeTerm;
                      const yLabel =
                        labelOffsetsByPoint.get(p.term)?.[tier] ?? cy - 10;

                      return (
                        <g key={`gpa-pt-${tier}-${p.term}`}>
                          {/* Subtle Min–Max whisker when term is active */}
                          {isActive && tp.maxGpa > tp.cutoffGpa && (
                            <>
                              <line
                                x1={cx}
                                y1={cy}
                                x2={cx}
                                y2={gpaToY(tp.maxGpa)}
                                stroke={st.color}
                                strokeOpacity={0.35}
                                strokeWidth={2.5}
                                strokeLinecap="round"
                              />
                              <line
                                x1={cx - 4}
                                y1={gpaToY(tp.maxGpa)}
                                x2={cx + 4}
                                y2={gpaToY(tp.maxGpa)}
                                stroke={st.color}
                                strokeOpacity={0.55}
                                strokeWidth={1.5}
                              />
                            </>
                          )}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isActive ? 6.5 : 5}
                            fill={st.color}
                            stroke="#ffffff"
                            strokeWidth={2}
                          />
                          <text
                            x={cx}
                            y={yLabel}
                            textAnchor="middle"
                            fontSize={11}
                            fontWeight={700}
                            fill={st.color}
                            paintOrder="stroke"
                            stroke="#f8fafc"
                            strokeWidth={3}
                            strokeLinejoin="round"
                          >
                            {tp.cutoffGpa.toFixed(2)}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {/* X-axis baseline */}
              <line
                x1={padLeft}
                y1={padTop + plotHeight}
                x2={padLeft + plotWidth}
                y2={padTop + plotHeight}
                stroke="#94a3b8"
                strokeWidth={1.2}
              />

              {/* X-axis labels: term code (2020.2, 2023.2, 2025.2...) + cohort badge */}
              {points.map((p, idx) => {
                const cx = getCenterX(idx);
                const isActive = p.term === activeTerm;
                const yBase = padTop + plotHeight + 10;
                return (
                  <g key={`xl-${p.term}`}>
                    <rect
                      x={cx - 38}
                      y={yBase}
                      width={76}
                      height={36}
                      rx={8}
                      fill={isActive ? "#c8102e" : "#ffffff"}
                      stroke={isActive ? "#c8102e" : "#e2e8f0"}
                      strokeWidth={1}
                    />
                    <text
                      x={cx}
                      y={yBase + 15}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight={700}
                      fill={isActive ? "#ffffff" : "#0f172a"}
                    >
                      {p.term}
                    </text>
                    <text
                      x={cx}
                      y={yBase + 29}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight={600}
                      fill={isActive ? "#ffe4e6" : "#64748b"}
                    >
                      {p.cohort ? `Khóa ${p.cohort}` : p.meta.academicYear}
                    </text>
                  </g>
                );
              })}

              {/* Invisible interactive hit zones */}
              {points.map((p, idx) => {
                const cx = getCenterX(idx);
                return (
                  <rect
                    key={`hit-${p.term}`}
                    x={cx - 56}
                    y={padTop}
                    width={112}
                    height={plotHeight + xAxisH}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => handleSelectTerm(p.term)}
                    onClick={() => handleSelectTerm(p.term)}
                  />
                );
              })}
            </svg>
          </div>

          {/* Interactive Selected Term Detail Panel */}
          {activePoint && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-[#c8102e] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                    {activePoint.term}
                  </span>
                  {activePoint.cohort && (
                    <span className="rounded-lg bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-white">
                      {activePoint.cohort}
                    </span>
                  )}
                  <span className="text-sm font-bold text-slate-900">
                    {activePoint.evalStudySemester
                      ? `Kỳ học thứ ${activePoint.evalStudySemester}`
                      : activePoint.meta.semesterLabel}{" "}
                    (lấy điểm kỳ {getEvalTermCode(activePoint.term)})
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      activePoint.dataKind === "recipient_stats"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                    }`}
                  >
                    {activePoint.dataKind === "recipient_stats"
                      ? `Danh sách cấp HB (${activePoint.totalAwards} suất)`
                      : "Bảng điểm chuẩn 2020"}
                  </span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {KKHT_TIER_ORDER.map((tier) => {
                  const tp = activePoint.tiers[tier];
                  const st = TIER_CHART_STYLE[tier];
                  return (
                    <div
                      key={`detail-${tier}`}
                      className={`rounded-xl border p-3 ${
                        tp
                          ? `${st.softBg} ${st.border}`
                          : "border-slate-200 bg-white/70 opacity-65"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-bold ${st.text}`}>
                          {st.label}
                        </span>
                        <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {st.multiplier}
                        </span>
                      </div>
                      {tp ? (
                        <div className="mt-1.5 space-y-1 text-xs text-slate-700">
                          <div className="flex items-baseline justify-between">
                            <span>Điểm chuẩn (Min GPA):</span>
                            <span className="font-mono text-sm font-bold text-slate-900">
                              {formatGpa(tp.cutoffGpa)}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between">
                            <span>Trung vị / Cao nhất:</span>
                            <span className="font-mono font-semibold tabular-nums">
                              {formatGpa(tp.medianGpa)} / {formatGpa(tp.maxGpa)}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between">
                            <span>ĐRL sàn{tp.avgDrl ? " / TB" : ""}:</span>
                            <span className="font-mono font-semibold tabular-nums">
                              ≥{tp.minDrl}
                              {tp.avgDrl ? ` / ${tp.avgDrl.toFixed(1)}` : ""}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between">
                            <span>
                              {activePoint.dataKind === "recipient_stats"
                                ? "Số suất:"
                                : "Số mục chuẩn:"}
                            </span>
                            <span className="font-semibold tabular-nums">
                              {tp.count}
                            </span>
                          </div>
                          {tp.avgAmountVnd !== undefined && (
                            <div className="flex items-baseline justify-between border-t border-black/10 pt-1 text-[11px]">
                              <span>Tiền HB TB:</span>
                              <span className="font-mono font-bold text-[#9e0b22]">
                                {formatVnd(tp.avgAmountVnd)}
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-slate-500">
                          Không phát sinh suất / điểm chuẩn trong kỳ này.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
