"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Pin,
  Plus,
  Trash2,
} from "lucide-react";
import {
  HUST_AFTERNOON_PERIODS,
  HUST_MORNING_PERIODS,
  formatDayLabel,
  formatMinutesToClock,
  groupCandidateClassesBySlot,
  intersectWeeks,
  type CandidateTimeSlot,
} from "@/lib/calculators/timetable";
import { getCourseColor } from "@/components/timetable/constants";
import type {
  ScheduleConflict,
  TimetableClass,
  TimetableSession,
} from "@/types/hust";

interface WeeklyGridProps {
  selectedClasses: TimetableClass[];
  hoveredClass: TimetableClass | null;
  /** Available classes for the currently focused course (rendered directly on the grid in Step 3). */
  candidateClasses?: TimetableClass[];
  focusedCourseId?: string | null;
  conflicts: ScheduleConflict[];
  selectedWeek: number | "all";
  colorIndexByCourse: Record<string, number>;
  pinnedClassIds: Set<string>;
  copiedClassId: string | null;
  readOnly?: boolean;
  onSelectEvent: (cls: TimetableClass) => void;
  onPickCandidateClass?: (cls: TimetableClass) => void;
  onPickCandidateSlot?: (slot: CandidateTimeSlot) => void;
  onHoverClass?: (cls: TimetableClass | null) => void;
  onCopyClassId: (classId: string) => void;
  onRemoveClass: (classId: string) => void;
  onTogglePin: (classId: string) => void;
}

type GridItem =
  | {
      kind: "selected";
      cls: TimetableClass;
      session: TimetableSession;
    }
  | {
      kind: "ghost";
      cls: TimetableClass;
      session: TimetableSession;
    }
  | {
      kind: "candidate";
      slot: CandidateTimeSlot;
      dayOfWeek: number;
      startMinutes: number;
      endMinutes: number;
    };

interface PositionedEvent {
  key: string;
  item: GridItem;
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  lane: number;
  totalLanes: number;
  hasRealConflict: boolean;
  hasAlternatingOverlap: boolean;
}

const PIXELS_PER_MINUTE = 1.02; // 60 min ≈ 61px — spacious, legible, proportional
const DEFAULT_START_MIN = 6 * 60 + 30; // 06:30
const DEFAULT_END_MIN = 18 * 60; // 18:00
const LUNCH_START_MIN = 11 * 60 + 45;
const LUNCH_END_MIN = 12 * 60 + 30;

function getItemBounds(item: GridItem): {
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  sortKey: string;
} {
  if (item.kind === "candidate") {
    return {
      dayOfWeek: item.dayOfWeek,
      startMinutes: item.startMinutes,
      endMinutes: item.endMinutes,
      sortKey: `z-${item.slot.key}`,
    };
  }
  return {
    dayOfWeek: item.session.dayOfWeek,
    startMinutes: item.session.startMinutes,
    endMinutes: item.session.endMinutes,
    sortKey: `${item.kind === "selected" ? "a" : "m"}-${item.cls.classId}`,
  };
}

function layoutDayEvents(
  items: GridItem[],
  conflictPairSet: Set<string>
): PositionedEvent[] {
  const sorted = [...items].sort((a, b) => {
    const ba = getItemBounds(a);
    const bb = getItemBounds(b);
    if (ba.startMinutes !== bb.startMinutes) {
      return ba.startMinutes - bb.startMinutes;
    }
    if (ba.endMinutes !== bb.endMinutes) {
      return bb.endMinutes - ba.endMinutes;
    }
    return ba.sortKey.localeCompare(bb.sortKey);
  });

  const clusters: Array<typeof sorted> = [];
  let currentCluster: typeof sorted = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    const b = getItemBounds(item);
    if (currentCluster.length === 0 || b.startMinutes < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, b.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = b.endMinutes;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const output: PositionedEvent[] = [];

  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const assigned: Array<{ item: GridItem; lane: number }> = [];

    for (const item of cluster) {
      const b = getItemBounds(item);
      let placedLane = -1;
      for (let l = 0; l < laneEnds.length; l += 1) {
        if (b.startMinutes >= laneEnds[l]) {
          placedLane = l;
          break;
        }
      }
      if (placedLane === -1) {
        placedLane = laneEnds.length;
        laneEnds.push(b.endMinutes);
      } else {
        laneEnds[placedLane] = b.endMinutes;
      }
      assigned.push({ item, lane: placedLane });
    }

    const totalLanes = Math.max(1, laneEnds.length);

    for (const entry of assigned) {
      const { item, lane } = entry;
      const b = getItemBounds(item);
      let hasRealConflict = false;
      let hasAlternatingOverlap = false;

      if (item.kind === "selected") {
        for (const other of assigned) {
          if (
            other.item.kind !== "selected" ||
            other.item.cls.classId === item.cls.classId
          ) {
            continue;
          }
          const ob = getItemBounds(other.item);
          const overlapsTime =
            b.startMinutes < ob.endMinutes && ob.startMinutes < b.endMinutes;
          if (!overlapsTime) continue;

          const pairKeyA = `${item.cls.classId}|${other.item.cls.classId}`;
          const pairKeyB = `${other.item.cls.classId}|${item.cls.classId}`;
          if (conflictPairSet.has(pairKeyA) || conflictPairSet.has(pairKeyB)) {
            hasRealConflict = true;
          } else if (
            intersectWeeks(item.session.weeks, other.item.session.weeks).length ===
            0
          ) {
            hasAlternatingOverlap = true;
          }
        }
      }

      const key =
        item.kind === "candidate"
          ? `cand-${item.slot.key}`
          : `${item.kind}-${item.cls.classId}-${item.session.dayOfWeek}-${item.session.startMinutes}-${item.session.sessionNo ?? 0}`;

      output.push({
        key,
        item,
        dayOfWeek: b.dayOfWeek,
        startMinutes: b.startMinutes,
        endMinutes: b.endMinutes,
        lane,
        totalLanes,
        hasRealConflict,
        hasAlternatingOverlap,
      });
    }
  }

  return output;
}

export function WeeklyGrid({
  selectedClasses,
  hoveredClass,
  candidateClasses = [],
  focusedCourseId = null,
  conflicts,
  selectedWeek,
  colorIndexByCourse,
  pinnedClassIds,
  copiedClassId,
  readOnly = false,
  onSelectEvent,
  onPickCandidateClass,
  onPickCandidateSlot,
  onHoverClass,
  onCopyClassId,
  onRemoveClass,
  onTogglePin,
}: WeeklyGridProps) {
  const { days, gridStartMin, gridEndMin, eventsByDay, candidateSlotsCount } =
    useMemo(() => {
      const conflictPairSet = new Set<string>();
      for (const c of conflicts) {
        conflictPairSet.add(`${c.classIdA}|${c.classIdB}`);
      }

      const filterByWeek = (s: TimetableSession) =>
        selectedWeek === "all" || s.weeks.includes(selectedWeek);

      let hasSunday = false;
      let minM = DEFAULT_START_MIN;
      let maxM = DEFAULT_END_MIN;

      const rawByDay = new Map<number, GridItem[]>();
      const pushItem = (day: number, startM: number, endM: number, item: GridItem) => {
        if (day === 8) hasSunday = true;
        if (startM < minM) minM = Math.max(5 * 60, Math.floor(startM / 30) * 30);
        if (endM > maxM) maxM = Math.min(23 * 60, Math.ceil(endM / 30) * 30);
        const arr = rawByDay.get(day) ?? [];
        arr.push(item);
        rawByDay.set(day, arr);
      };

      for (const cls of selectedClasses) {
        for (const s of cls.sessions) {
          if (!filterByWeek(s)) continue;
          pushItem(s.dayOfWeek, s.startMinutes, s.endMinutes, {
            kind: "selected",
            cls,
            session: s,
          });
        }
      }

      // Group candidate classes by exact time slot so parallel rooms never collapse into slivers
      const candSlots =
        !readOnly && candidateClasses.length > 0
          ? groupCandidateClassesBySlot(candidateClasses, selectedWeek)
          : [];

      for (const slot of candSlots) {
        pushItem(slot.dayOfWeek, slot.startMinutes, slot.endMinutes, {
          kind: "candidate",
          slot,
          dayOfWeek: slot.dayOfWeek,
          startMinutes: slot.startMinutes,
          endMinutes: slot.endMinutes,
        });
      }

      // Hover ghost only when hovering a class not already rendered as a candidate or selected
      if (
        !readOnly &&
        hoveredClass &&
        !selectedClasses.some((c) => c.classId === hoveredClass.classId) &&
        !candidateClasses.some((c) => c.classId === hoveredClass.classId)
      ) {
        for (const s of hoveredClass.sessions) {
          if (!filterByWeek(s)) continue;
          pushItem(s.dayOfWeek, s.startMinutes, s.endMinutes, {
            kind: "ghost",
            cls: hoveredClass,
            session: s,
          });
        }
      }

      const daysList = hasSunday ? [2, 3, 4, 5, 6, 7, 8] : [2, 3, 4, 5, 6, 7];
      const laidOut = new Map<number, PositionedEvent[]>();
      for (const d of daysList) {
        laidOut.set(d, layoutDayEvents(rawByDay.get(d) ?? [], conflictPairSet));
      }

      return {
        days: daysList,
        gridStartMin: minM,
        gridEndMin: maxM,
        eventsByDay: laidOut,
        candidateSlotsCount: candSlots.length,
      };
    }, [
      selectedClasses,
      candidateClasses,
      hoveredClass,
      conflicts,
      selectedWeek,
      readOnly,
    ]);

  const totalHeight = Math.round(
    (gridEndMin - gridStartMin) * PIXELS_PER_MINUTE
  );
  const hourTicks = useMemo(() => {
    const startHour = Math.ceil(gridStartMin / 60);
    const endHour = Math.floor(gridEndMin / 60);
    const ticks: number[] = [];
    for (let h = startHour; h <= endHour; h += 1) {
      ticks.push(h * 60);
    }
    return ticks;
  }, [gridStartMin, gridEndMin]);

  const toTop = (min: number) => (min - gridStartMin) * PIXELS_PER_MINUTE;
  const lunchTop = toTop(LUNCH_START_MIN);
  const lunchHeight = (LUNCH_END_MIN - LUNCH_START_MIN) * PIXELS_PER_MINUTE;
  const focusedColor = focusedCourseId
    ? getCourseColor(colorIndexByCourse[focusedCourseId] ?? 0)
    : getCourseColor(0);

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="min-w-[740px]">
        {/* Sticky Day Header */}
        <div
          className="grid border-b border-slate-200 bg-slate-50/95"
          style={{
            gridTemplateColumns: `78px repeat(${days.length}, minmax(0, 1fr))`,
          }}
        >
          <div className="flex flex-col items-center justify-center border-r border-slate-200 px-2 py-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <span>Giờ / Tiết</span>
            {selectedWeek !== "all" && (
              <span className="mt-0.5 rounded bg-[#c8102e] px-1.5 py-0.5 text-[9px] font-bold text-white">
                T{selectedWeek}
              </span>
            )}
          </div>
          {days.map((d) => {
            const dayEvs = eventsByDay.get(d) ?? [];
            const selectedCount = dayEvs.filter(
              (e) => e.item.kind === "selected"
            ).length;
            const candCount = dayEvs.filter(
              (e) => e.item.kind === "candidate"
            ).length;
            return (
              <div
                key={d}
                className="flex flex-col items-center justify-center border-r border-slate-200/80 px-2 py-2.5 last:border-r-0"
              >
                <span className="text-xs font-bold text-slate-900">
                  {formatDayLabel(d)}
                </span>
                <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                  {selectedCount > 0 ? `${selectedCount} đã chọn` : "Trống"}
                  {candCount > 0 && (
                    <span className="ml-1 font-semibold text-[#c8102e]">
                      · +{candCount} khung
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </div>

        {/* Time Body */}
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: `78px repeat(${days.length}, minmax(0, 1fr))`,
            height: `${totalHeight}px`,
          }}
        >
          {/* Left Time & HUST Period Ruler */}
          <div className="relative border-r border-slate-200 bg-slate-50/60 select-none">
            {hourTicks.map((m) => (
              <div
                key={`lbl-${m}`}
                className="absolute right-1.5 -translate-y-1/2 font-mono text-[10px] font-semibold text-slate-500 tabular-nums"
                style={{ top: `${toTop(m)}px` }}
              >
                {formatMinutesToClock(m)}
              </div>
            ))}

            {[...HUST_MORNING_PERIODS, ...HUST_AFTERNOON_PERIODS].map((p) => {
              const mid = (p.start + p.end) / 2;
              if (mid < gridStartMin || mid > gridEndMin) return null;
              const prefix = p.start < 12 * 60 ? "S" : "C";
              return (
                <div
                  key={`${prefix}${p.period}`}
                  title={`Kíp ${prefix === "S" ? "Sáng" : "Chiều"} Tiết ${p.period}: ${p.label}`}
                  className="absolute left-1 -translate-y-1/2 rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-600"
                  style={{ top: `${toTop(mid)}px` }}
                >
                  {prefix}
                  {p.period}
                </div>
              );
            })}
          </div>

          {/* Day Columns */}
          {days.map((d) => {
            const events = eventsByDay.get(d) ?? [];
            return (
              <div
                key={`col-${d}`}
                className="relative border-r border-slate-200/70 last:border-r-0"
              >
                {/* Hour Gridlines */}
                {hourTicks.map((m) => (
                  <div
                    key={`ln-${d}-${m}`}
                    className="pointer-events-none absolute inset-x-0 border-t border-slate-100"
                    style={{ top: `${toTop(m)}px` }}
                  />
                ))}

                {/* Lunch break band */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 border-y border-dashed border-slate-200 bg-slate-50/75"
                  style={{
                    top: `${lunchTop}px`,
                    height: `${lunchHeight}px`,
                  }}
                >
                  {d === 2 && (
                    <span className="absolute top-1/2 left-2 -translate-y-1/2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Nghỉ trưa 11:45–12:30
                    </span>
                  )}
                </div>

                {/* Placed Events: Selected, Clickable Candidate Slots, and Ghost Previews */}
                {events.map((ev) => {
                  const top = toTop(ev.startMinutes);
                  const height = Math.max(
                    42,
                    (ev.endMinutes - ev.startMinutes) * PIXELS_PER_MINUTE - 2
                  );
                  const widthPct = 100 / ev.totalLanes;
                  const leftPct = ev.lane * widthPct;
                  const isCompact = height < 68;

                  // 1. CLICKABLE AVAILABLE CLASS CANDIDATE SLOT (Step 3 core interaction!)
                  if (ev.item.kind === "candidate") {
                    const { slot } = ev.item;
                    const singleCls =
                      slot.classes.length === 1 ? slot.classes[0] : null;
                    const firstCls = slot.classes[0];
                    const firstSess = slot.sessions[0];
                    const isHoveredMatch =
                      Boolean(hoveredClass) &&
                      slot.classes.some(
                        (c) =>
                          c.classId === hoveredClass?.classId ||
                          (hoveredClass?.companionClassId &&
                            c.classId === hoveredClass.companionClassId)
                      );

                    return (
                      <button
                        key={ev.key}
                        type="button"
                        onClick={() => {
                          if (singleCls && onPickCandidateClass) {
                            onPickCandidateClass(singleCls);
                          } else if (onPickCandidateSlot) {
                            onPickCandidateSlot(slot);
                          } else if (firstCls && onPickCandidateClass) {
                            onPickCandidateClass(firstCls);
                          }
                        }}
                        onMouseEnter={() => {
                          if (singleCls && onHoverClass) onHoverClass(singleCls);
                        }}
                        onMouseLeave={() => {
                          if (onHoverClass) onHoverClass(null);
                        }}
                        title={
                          singleCls
                            ? `Bấm để CHỌN lớp ${singleCls.classId} (${singleCls.classType}) — ${singleCls.courseId}\nPhòng: ${firstSess?.room || "Chưa rõ"}\nTuần: ${firstSess?.weeksRaw || ""}`
                            : `Có ${slot.classes.length} lớp khả dụng cùng khung giờ — bấm để chọn mã lớp`
                        }
                        className={`group/cand absolute z-20 flex cursor-pointer flex-col overflow-hidden rounded-lg border-2 border-dashed p-1.5 text-left transition-all hover:z-30 hover:scale-[1.01] hover:shadow-md focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c8102e] ${
                          isHoveredMatch
                            ? "border-[#c8102e] bg-rose-100/95 ring-2 ring-[#c8102e]/30 shadow-md"
                            : `${focusedColor.ghost} hover:border-[#c8102e] hover:bg-rose-50/95`
                        }`}
                        style={{
                          top: `${top + 1}px`,
                          height: `${height}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                      >
                        <div className="flex items-start justify-between gap-1 leading-none">
                          <div className="flex min-w-0 flex-wrap items-center gap-1">
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#c8102e] px-1 py-0.5 text-[9px] font-bold text-white shadow-2xs">
                              <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>
                                {singleCls ? "Chọn" : `${slot.classes.length} lớp`}
                              </span>
                            </span>
                            <span className="truncate font-mono text-[10px] font-bold text-slate-900">
                              {singleCls
                                ? `#${singleCls.classId}`
                                : firstCls.courseId}
                            </span>
                          </div>
                          {singleCls && (
                            <span className="shrink-0 rounded bg-white/90 px-1 py-0.5 text-[8.5px] font-bold text-slate-700">
                              {singleCls.classType}
                            </span>
                          )}
                        </div>

                        {!isCompact && (
                          <p className="mt-1 truncate text-[10px] font-semibold text-slate-800">
                            {singleCls
                              ? `${firstSess?.room || "Chưa rõ phòng"}${singleCls.maxCapacity ? ` · ${singleCls.registeredCount ?? 0}/${singleCls.maxCapacity}` : ""}`
                              : `Phòng: ${Array.from(
                                  new Set(
                                    slot.sessions
                                      .map((s) => s.room)
                                      .filter(Boolean)
                                  )
                                )
                                  .slice(0, 2)
                                  .join(", ") || "Nhiều phòng"}`}
                          </p>
                        )}

                        <div className="mt-auto flex items-center justify-between gap-1 pt-0.5 text-[9px] font-medium text-slate-600 tabular-nums">
                          <span className="truncate">
                            {formatMinutesToClock(ev.startMinutes)}–
                            {formatMinutesToClock(ev.endMinutes)}
                          </span>
                          {singleCls && singleCls.companionClassId && (
                            <span className="shrink-0 rounded bg-white/80 px-1 font-mono text-[8.5px] font-bold text-indigo-700">
                              LT {singleCls.companionClassId}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  }

                  // 2. HOVER GHOST PREVIEW
                  if (ev.item.kind === "ghost") {
                    const cls = ev.item.cls;
                    const color = getCourseColor(
                      colorIndexByCourse[cls.courseId] ?? 0
                    );
                    return (
                      <div
                        key={ev.key}
                        className={`pointer-events-none absolute z-30 rounded-lg border-2 border-dashed p-1.5 backdrop-blur-[1px] ${color.ghost}`}
                        style={{
                          top: `${top + 1}px`,
                          height: `${height}px`,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                        }}
                      >
                        <p className="truncate font-mono text-[10px] font-bold text-slate-900">
                          Xem trước: {cls.courseId} ({cls.classType})
                        </p>
                        <p className="truncate text-[10px] font-medium text-slate-800">
                          #{cls.classId} · {ev.item.session.room || "Chưa rõ phòng"}
                        </p>
                      </div>
                    );
                  }

                  // 3. CONFIRMED SELECTED CLASS BLOCK
                  const { cls, session } = ev.item;
                  const color = getCourseColor(
                    colorIndexByCourse[cls.courseId] ?? 0
                  );
                  const isPinned = pinnedClassIds.has(cls.classId);
                  const isCopied = copiedClassId === cls.classId;
                  const isDimmedByFocus =
                    Boolean(focusedCourseId) &&
                    candidateSlotsCount > 0 &&
                    cls.courseId !== focusedCourseId &&
                    !ev.hasRealConflict;

                  return (
                    <div
                      key={ev.key}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectEvent(cls)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectEvent(cls);
                        }
                      }}
                      title={`${cls.courseId} - ${cls.courseNameVi}\nMã lớp: ${cls.classId} (${cls.classType})\nGiờ: ${formatMinutesToClock(ev.startMinutes)}–${formatMinutesToClock(ev.endMinutes)}\nPhòng: ${session.room || "Chưa rõ"}\nTuần: ${session.weeksRaw}`}
                      className={`group absolute z-10 flex cursor-pointer flex-col overflow-hidden rounded-lg border p-1.5 text-left shadow-xs transition-all hover:z-20 hover:opacity-100 hover:shadow-md focus:z-20 focus:ring-2 focus:ring-[#c8102e] focus:outline-none ${
                        ev.hasRealConflict
                          ? "border-2 border-rose-600 bg-rose-50/95 text-rose-950 ring-2 ring-rose-300/70"
                          : `${color.bg} ${color.border} ${color.text}`
                      } ${isDimmedByFocus ? "opacity-80" : ""}`}
                      style={{
                        top: `${top + 1}px`,
                        height: `${height}px`,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-1 leading-none">
                          {ev.hasRealConflict && (
                            <AlertTriangle
                              className="h-3 w-3 shrink-0 text-rose-600"
                              aria-hidden="true"
                            />
                          )}
                          {isPinned && (
                            <Pin
                              className="h-2.5 w-2.5 shrink-0 fill-[#c8102e] text-[#c8102e]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="font-mono text-[10px] font-bold">
                            {cls.courseId}
                          </span>
                          <span className="rounded bg-white/75 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-700">
                            {cls.classType}
                          </span>
                          {ev.hasAlternatingOverlap && !ev.hasRealConflict && (
                            <span
                              title="Cùng khung giờ nhưng khác tuần học — không trùng lịch!"
                              className="rounded bg-emerald-100 px-1 py-0.5 text-[8.5px] font-bold text-emerald-800"
                            >
                              Cách tuần
                            </span>
                          )}
                        </div>

                        {!readOnly && (
                          <div
                            className="hidden shrink-0 items-center gap-0.5 group-hover:flex"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onTogglePin(cls.classId)}
                              title={isPinned ? "Bỏ ghim lớp" : "Ghim lớp cố định"}
                              aria-label={
                                isPinned ? "Bỏ ghim lớp" : "Ghim lớp cố định"
                              }
                              className={`rounded p-0.5 hover:bg-white/90 ${
                                isPinned ? "text-[#c8102e]" : "text-slate-500"
                              }`}
                            >
                              <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveClass(cls.classId)}
                              title="Gỡ lớp khỏi lịch"
                              aria-label={`Gỡ lớp ${cls.classId}`}
                              className="rounded p-0.5 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                            >
                              <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>

                      {!isCompact && (
                        <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-tight font-semibold">
                          {cls.courseNameVi}
                        </p>
                      )}

                      <div className="mt-auto space-y-0.5 pt-0.5 text-[9.5px] leading-tight opacity-90">
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCopyClassId(cls.classId);
                            }}
                            title="Nhấn để copy mã lớp"
                            className="inline-flex items-center gap-0.5 rounded bg-white/75 px-1 font-mono font-bold text-slate-800 hover:bg-white"
                          >
                            <span>{cls.classId}</span>
                            {isCopied ? (
                              <Check
                                className="h-2.5 w-2.5 text-emerald-600"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy
                                className="h-2.5 w-2.5 opacity-60"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                          <span className="truncate font-semibold">
                            {session.room || "—"}
                          </span>
                        </div>
                        {height >= 88 && (
                          <p className="truncate font-mono text-[9px] text-slate-600">
                            T: {session.weeksRaw}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
