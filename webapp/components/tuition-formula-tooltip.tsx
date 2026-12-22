"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Calculator, Info } from "lucide-react";
import { explainTchpRuleLabel, formatVnd } from "@/lib/formatters";
import type { CurriculumCourse, ProgramTuition } from "@/types/hust";

export type TuitionFormulaPayload =
  | {
      kind: "program";
      programCode: string;
      programName?: string;
      tuition: ProgramTuition;
    }
  | {
      kind: "course";
      course: CurriculumCourse;
      majorUnitPriceVnd?: number;
    };

interface TuitionFormulaTooltipProps {
  payload: TuitionFormulaPayload;
  children: ReactNode;
  className?: string;
  align?: "left" | "center" | "right";
}

interface FloatingCoords {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  placement: "above" | "below";
  arrowOffsetPx: number;
}

export function TuitionFormulaTooltip({
  payload,
  children,
  className = "",
  align = "center",
}: TuitionFormulaTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<FloatingCoords | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const openNow = useCallback(() => {
    clearCloseTimer();
    setOpen(true);
  }, [clearCloseTimer]);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 120);
  }, [clearCloseTimer]);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelWidth = Math.min(400, vw - 24);
    const triggerCenterX =
      align === "right"
        ? rect.right - Math.min(48, rect.width / 2)
        : align === "left"
          ? rect.left + Math.min(48, rect.width / 2)
          : rect.left + rect.width / 2;

    const rawLeft = triggerCenterX - panelWidth / 2;
    const clampedLeft = Math.max(12, Math.min(rawLeft, vw - panelWidth - 12));
    const arrowOffsetPx = Math.max(
      18,
      Math.min(triggerCenterX - clampedLeft, panelWidth - 18)
    );

    const measuredHeight = tooltipRef.current?.offsetHeight ?? 230;
    const hasRoomAbove =
      rect.top >= measuredHeight + 18 || rect.top >= 200;
    const maxHeight = hasRoomAbove
      ? Math.max(120, rect.top - 48)
      : Math.max(120, vh - rect.bottom - 48);

    setCoords({
      left: clampedLeft,
      top: hasRoomAbove ? rect.top - 10 : rect.bottom + 10,
      width: panelWidth,
      maxHeight,
      placement: hasRoomAbove ? "above" : "below",
      arrowOffsetPx,
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }

    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !tooltipRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleScrollOrResize() {
      updatePosition();
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, updatePosition]);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  return (
    <>
      <div
        ref={triggerRef}
        tabIndex={0}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={openNow}
        onMouseLeave={scheduleClose}
        onFocus={openNow}
        onBlur={(e) => {
          const next = e.relatedTarget as Node | null;
          if (next && tooltipRef.current?.contains(next)) return;
          scheduleClose();
        }}
        onClick={(e) => {
          // Allow touch/click users to inspect formula without accidentally toggling when clicking inner links/checkboxes
          const targetEl = e.target as HTMLElement | null;
          if (targetEl?.closest("a, button, input")) return;
          setOpen((prev) => !prev);
        }}
        className={`group/tip relative inline-flex max-w-full cursor-help items-center gap-1 focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8102e] ${className}`}
      >
        {children}
        <Info
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-colors group-hover/tip:text-[#c8102e] group-focus-visible/tip:text-[#c8102e]"
        />
      </div>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={openNow}
            onMouseLeave={scheduleClose}
            style={{
              position: "fixed",
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              width: `${coords.width}px`,
              transform:
                coords.placement === "above"
                  ? "translateY(-100%)"
                  : "translateY(0)",
              zIndex: 80,
            }}
            className="rounded-2xl border border-slate-700/90 bg-slate-900 p-3 text-left text-xs text-slate-100 shadow-2xl ring-1 ring-white/10"
          >
            {/* Pointer Arrow */}
            <span
              aria-hidden="true"
              style={{ left: `${coords.arrowOffsetPx}px` }}
              className={`absolute h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-slate-900 ${
                coords.placement === "above"
                  ? "-bottom-1.5 border-r border-b border-slate-700/90"
                  : "-top-1.5 border-t border-l border-slate-700/90"
              }`}
            />

            <div
              style={{ maxHeight: `${coords.maxHeight}px` }}
              className="overflow-y-auto pr-0.5"
            >
              {payload.kind === "program" ? (
                <ProgramTooltipBody
                  programCode={payload.programCode}
                  programName={payload.programName}
                  tuition={payload.tuition}
                />
              ) : (
                <CourseTooltipBody
                  course={payload.course}
                  majorUnitPriceVnd={payload.majorUnitPriceVnd}
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function ProgramTooltipBody({
  programCode,
  programName,
  tuition,
}: {
  programCode: string;
  programName?: string;
  tuition: ProgramTuition;
}) {
  const computed = tuition.computed;

  return (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-2 border-b border-slate-700/80 pb-2">
        <div>
          <p className="flex items-center gap-1.5 font-bold text-white">
            <Calculator className="h-3.5 w-3.5 text-rose-400" />
            <span>Cách tính học phí ngành {programCode}</span>
          </p>
          {programName && (
            <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-300">
              {programName}
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-md bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-200">
          QĐ 12006
        </span>
      </div>

      {computed?.breakdownRows && computed.breakdownRows.length > 0 && (
        <div className="space-y-1.5">
          {computed.breakdownRows.map((row) => (
            <div
              key={row.label}
              className="flex items-start justify-between gap-2 text-[11px] leading-snug"
            >
              <span className="text-slate-300">
                {row.label}
                {row.tchp > 0 && tuition.billingMode === "tchp" && (
                  <span className="block font-mono text-[10px] text-slate-400">
                    {row.tchp} TCHP × {formatVnd(row.unitPriceVnd)}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-mono font-semibold text-white">
                {formatVnd(row.amountVnd)}
              </span>
            </div>
          ))}
        </div>
      )}

      {computed && (
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-800/90 p-2 text-center">
          <div>
            <p className="text-[10px] text-slate-400">TB / kỳ</p>
            <p className="font-mono text-[11px] font-bold text-emerald-300">
              {formatVnd(computed.avgSemesterVnd)}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-400">TB / năm</p>
            <p className="font-mono text-[11px] font-bold text-amber-300">
              {formatVnd(computed.avgYearVnd)}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-slate-400">Toàn khóa</p>
            <p className="font-mono text-[11px] font-bold text-white">
              {formatVnd(computed.totalDegreeTuitionVnd)}
            </p>
          </div>
        </div>
      )}

      {computed?.formulaText && (
        <p className="text-[11px] leading-relaxed text-slate-300">
          {computed.formulaText}
        </p>
      )}
    </div>
  );
}

function CourseTooltipBody({
  course,
  majorUnitPriceVnd,
}: {
  course: CurriculumCourse;
  majorUnitPriceVnd?: number;
}) {
  const isLowerGenEdRate =
    majorUnitPriceVnd !== undefined &&
    course.unitPriceVnd > 0 &&
    course.unitPriceVnd < majorUnitPriceVnd;

  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2 border-b border-slate-700/80 pb-2">
        <div>
          <p className="font-bold text-white">
            {course.courseId ? `${course.courseId} — ` : ""}
            {course.nameVi}
          </p>
          {course.creditInfo && (
            <p className="mt-0.5 font-mono text-[11px] text-slate-300">
              Cấu trúc TCHT: {course.creditInfo} (LT-BT-TN-TH)
            </p>
          )}
        </div>
        <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
          {course.tchp} TCHP
        </span>
      </div>

      <p className="text-[11px] text-slate-300">
        • Quy đổi: <span className="font-medium text-white">{explainTchpRuleLabel(course.tchpRule)}</span>
      </p>

      {course.tchp > 0 ? (
        <div className="rounded-xl bg-slate-800/90 px-2.5 py-2">
          <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
            <span className="text-slate-300">
              {course.tchp} TCHP × {formatVnd(course.unitPriceVnd)}
            </span>
            <span className="font-bold text-emerald-300">
              = {formatVnd(course.estimatedTuitionVnd)}
            </span>
          </div>
          {isLowerGenEdRate && (
            <p className="mt-1 text-[10px] text-sky-300">
              Áp dụng mức trần 750.000 ₫/TCHP cho LLCT / GDTC / Tiếng Anh cơ bản (Mục I.2 QĐ 12006).
            </p>
          )}
        </div>
      ) : (
        <p className="rounded-xl bg-slate-800/90 px-2.5 py-1.5 text-[11px] text-slate-300">
          Học phần 0 TCHP (GDQP-AN thu riêng theo học kỳ quân sự).
        </p>
      )}
    </div>
  );
}
