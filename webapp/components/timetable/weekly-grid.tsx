"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Pin,
  Trash2,
} from "lucide-react";
import {
  HUST_AFTERNOON_PERIODS,
  HUST_MORNING_PERIODS,
  formatDayLabel,
  formatMinutesToClock,
  intersectWeeks,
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
  conflicts: ScheduleConflict[];
  selectedWeek: number | "all";
  colorIndexByCourse: Record<string, number>;
  pinnedClassIds: Set<string>;
  copiedClassId: string | null;
  onSelectEvent: (cls: TimetableClass) => void;
  onCopyClassId: (classId: string) => void;
  onRemoveClass: (classId: string) => void;
  onTogglePin: (classId: string) => void;
}

interface PositionedEvent {
  key: string;
  cls: TimetableClass;
  session: TimetableSession;
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  lane: number;
  totalLanes: number;
  hasRealConflict: boolean;
  hasAlternatingOverlap: boolean;
  isGhost?: boolean;
}

const PIXELS_PER_MINUTE = 1.02; // 60 min ≈ 61px — spacious, legible, proportional
const DEFAULT_START_MIN = 6 * 60 + 30; // 06:30
const DEFAULT_END_MIN = 18 * 60; // 18:00
const LUNCH_START_MIN = 11 * 60 + 45;
const LUNCH_END_MIN = 12 * 60 + 30;

function layoutDayEvents(
  items: Array<{ cls: TimetableClass; session: TimetableSession; isGhost?: boolean }>,
  conflictPairSet: Set<string>
): PositionedEvent[] {
  const sorted = [...items].sort((a, b) => {
    if (a.session.startMinutes !== b.session.startMinutes) {
      return a.session.startMinutes - b.session.startMinutes;
    }
    if (a.session.endMinutes !== b.session.endMinutes) {
      return b.session.endMinutes - a.session.endMinutes;
    }
    return a.cls.classId.localeCompare(b.cls.classId);
  });

  // Cluster overlapping events (by time) into connected components so lanes fill cleanly
  const clusters: Array<typeof sorted> = [];
  let currentCluster: typeof sorted = [];
  let clusterEnd = -1;

  for (const item of sorted) {
    if (currentCluster.length === 0 || item.session.startMinutes < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.session.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.session.endMinutes;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const output: PositionedEvent[] = [];

  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const assigned: Array<{
      item: (typeof sorted)[number];
      lane: number;
    }> = [];

    for (const item of cluster) {
      let placedLane = -1;
      for (let l = 0; l < laneEnds.length; l += 1) {
        if (item.session.startMinutes >= laneEnds[l]) {
          placedLane = l;
          break;
        }
      }
      if (placedLane === -1) {
        placedLane = laneEnds.length;
        laneEnds.push(item.session.endMinutes);
      } else {
        laneEnds[placedLane] = item.session.endMinutes;
      }
      assigned.push({ item, lane: placedLane });
    }

    const totalLanes = Math.max(1, laneEnds.length);

    for (const entry of assigned) {
      const { item, lane } = entry;
      let hasRealConflict = false;
      let hasAlternatingOverlap = false;

      if (!item.isGhost) {
        for (const other of assigned) {
          if (other.item.isGhost || other.item.cls.classId === item.cls.classId) {
            continue;
          }
          const overlapsTime =
            item.session.startMinutes < other.item.session.endMinutes &&
            other.item.session.startMinutes < item.session.endMinutes;
          if (!overlapsTime) continue;

          const pairKeyA = `${item.cls.classId}|${other.item.cls.classId}`;
          const pairKeyB = `${other.item.cls.classId}|${item.cls.classId}`;
          if (conflictPairSet.has(pairKeyA) || conflictPairSet.has(pairKeyB)) {
            hasRealConflict = true;
          } else if (intersectWeeks(item.session.weeks, other.item.session.weeks).length === 0) {
            hasAlternatingOverlap = true;
          }
        }
      }

      output.push({
        key: `${item.isGhost ? "ghost-" : ""}${item.cls.classId}-${item.session.dayOfWeek}-${item.session.startMinutes}-${item.session.sessionNo ?? 0}`,
        cls: item.cls,
        session: item.session,
        dayOfWeek: item.session.dayOfWeek,
        startMinutes: item.session.startMinutes,
        endMinutes: item.session.endMinutes,
        lane,
        totalLanes,
        hasRealConflict,
        hasAlternatingOverlap,
        isGhost: item.isGhost,
      });
    }
  }

  return output;
}

export function WeeklyGrid({
  selectedClasses,
  hoveredClass,
  conflicts,
  selectedWeek,
  colorIndexByCourse,
  pinnedClassIds,
  copiedClassId,
  onSelectEvent,
  onCopyClassId,
  onRemoveClass,
  onTogglePin,
}: WeeklyGridProps) {
  const { days, gridStartMin, gridEndMin, eventsByDay } = useMemo(() => {
    const conflictPairSet = new Set<string>();
    for (const c of conflicts) {
      conflictPairSet.add(`${c.classIdA}|${c.classIdB}`);
    }

    const filterByWeek = (s: TimetableSession) =>
      selectedWeek === "all" || s.weeks.includes(selectedWeek);

    let hasSunday = false;
    let minM = DEFAULT_START_MIN;
    let maxM = DEFAULT_END_MIN;

    const rawByDay = new Map<
      number,
      Array<{ cls: TimetableClass; session: TimetableSession; isGhost?: boolean }>
    >();

    const pushClass = (cls: TimetableClass, isGhost = false) => {
      for (const s of cls.sessions) {
        if (!filterByWeek(s)) continue;
        if (s.dayOfWeek === 8) hasSunday = true;
        if (s.startMinutes < minM) minM = Math.max(5 * 60, Math.floor(s.startMinutes / 30) * 30);
        if (s.endMinutes > maxM) maxM = Math.min(23 * 60, Math.ceil(s.endMinutes / 30) * 30);
        const arr = rawByDay.get(s.dayOfWeek) ?? [];
        arr.push({ cls, session: s, isGhost });
        rawByDay.set(s.dayOfWeek, arr);
      }
    };

    for (const cls of selectedClasses) {
      pushClass(cls, false);
    }

    if (
      hoveredClass &&
      !selectedClasses.some((c) => c.classId === hoveredClass.classId)
    ) {
      pushClass(hoveredClass, true);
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
    };
  }, [selectedClasses, hoveredClass, conflicts, selectedWeek]);

  const totalHeight = Math.round((gridEndMin - gridStartMin) * PIXELS_PER_MINUTE);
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

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="min-w-[760px]">
        {/* Sticky Day Header */}
        <div
          className="grid border-b border-slate-200 bg-slate-50/95"
          style={{
            gridTemplateColumns: `84px repeat(${days.length}, minmax(0, 1fr))`,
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
            const count = (eventsByDay.get(d) ?? []).filter((e) => !e.isGhost).length;
            return (
              <div
                key={d}
                className="flex flex-col items-center justify-center border-r border-slate-200/80 px-2 py-2.5 last:border-r-0"
              >
                <span className="text-xs font-bold text-slate-900">
                  {formatDayLabel(d)}
                </span>
                <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                  {count > 0 ? `${count} buổi học` : "Trống"}
                </span>
              </div>
            );
          })}
        </div>

        {/* Time Body */}
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: `84px repeat(${days.length}, minmax(0, 1fr))`,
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

            {/* Subtle HUST period markers */}
            {[...HUST_MORNING_PERIODS, ...HUST_AFTERNOON_PERIODS].map((p) => {
              const mid = (p.start + p.end) / 2;
              if (mid < gridStartMin || mid > gridEndMin) return null;
              const prefix = p.start < 12 * 60 ? "S" : "C";
              return (
                <div
                  key={`${prefix}${p.period}`}
                  title={`Kíp ${prefix === "S" ? "Sáng" : "Chiều"} Tiết ${p.period}: ${p.label}`}
                  className="absolute left-1.5 -translate-y-1/2 rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-600"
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

                {/* Placed Class Events & Hover Ghost */}
                {events.map((ev) => {
                  const top = toTop(ev.startMinutes);
                  const height = Math.max(
                    38,
                    (ev.endMinutes - ev.startMinutes) * PIXELS_PER_MINUTE - 2
                  );
                  const widthPct = 100 / ev.totalLanes;
                  const leftPct = ev.lane * widthPct;
                  const color = getCourseColor(
                    colorIndexByCourse[ev.cls.courseId] ?? 0
                  );
                  const isPinned = pinnedClassIds.has(ev.cls.classId);
                  const isCopied = copiedClassId === ev.cls.classId;
                  const isCompact = height < 68;

                  if (ev.isGhost) {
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
                          Xem trước: {ev.cls.courseId} ({ev.cls.classType})
                        </p>
                        <p className="truncate text-[10px] font-medium text-slate-800">
                          #{ev.cls.classId} · {ev.session.room || "Chưa rõ phòng"}
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={ev.key}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectEvent(ev.cls)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectEvent(ev.cls);
                        }
                      }}
                      title={`${ev.cls.courseId} - ${ev.cls.courseNameVi}\nMã lớp: ${ev.cls.classId} (${ev.cls.classType})\nGiờ: ${formatMinutesToClock(ev.startMinutes)}–${formatMinutesToClock(ev.endMinutes)}\nPhòng: ${ev.session.room || "Chưa rõ"}\nTuần: ${ev.session.weeksRaw}`}
                      className={`group absolute z-10 flex cursor-pointer flex-col overflow-hidden rounded-lg border p-1.5 text-left shadow-xs transition-all hover:z-20 hover:shadow-md focus:z-20 focus:ring-2 focus:ring-[#c8102e] focus:outline-none ${
                        ev.hasRealConflict
                          ? "border-2 border-rose-600 bg-rose-50/95 text-rose-950 ring-2 ring-rose-300/70"
                          : `${color.bg} ${color.border} ${color.text}`
                      }`}
                      style={{
                        top: `${top + 1}px`,
                        height: `${height}px`,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                    >
                      {/* Top row: Course code + type + conflict/pin/actions */}
                      <div className="flex items-start justify-between gap-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-1 leading-none">
                          {ev.hasRealConflict && (
                            <AlertTriangle className="h-3 w-3 shrink-0 text-rose-600" />
                          )}
                          {isPinned && (
                            <Pin className="h-2.5 w-2.5 shrink-0 fill-[#c8102e] text-[#c8102e]" />
                          )}
                          <span className="font-mono text-[10px] font-bold">
                            {ev.cls.courseId}
                          </span>
                          <span className="rounded bg-white/75 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-700">
                            {ev.cls.classType}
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

                        <div
                          className="hidden shrink-0 items-center gap-0.5 group-hover:flex"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onTogglePin(ev.cls.classId)}
                            title={isPinned ? "Bỏ ghim lớp" : "Ghim lớp cố định"}
                            aria-label={isPinned ? "Bỏ ghim lớp" : "Ghim lớp cố định"}
                            className={`rounded p-0.5 hover:bg-white/90 ${
                              isPinned ? "text-[#c8102e]" : "text-slate-500"
                            }`}
                          >
                            <Pin className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveClass(ev.cls.classId)}
                            title="Gỡ lớp khỏi lịch"
                            aria-label={`Gỡ lớp ${ev.cls.classId}`}
                            className="rounded p-0.5 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>

                      {/* Course Name */}
                      {!isCompact && (
                        <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-tight font-semibold">
                          {ev.cls.courseNameVi}
                        </p>
                      )}

                      {/* Bottom Metadata */}
                      <div className="mt-auto space-y-0.5 pt-0.5 text-[9.5px] leading-tight opacity-90">
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCopyClassId(ev.cls.classId);
                            }}
                            title="Nhấn để copy mã lớp"
                            className="inline-flex items-center gap-0.5 rounded bg-white/75 px-1 font-mono font-bold text-slate-800 hover:bg-white"
                          >
                            <span>{ev.cls.classId}</span>
                            {isCopied ? (
                              <Check className="h-2.5 w-2.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-2 w-2 opacity-60" />
                            )}
                          </button>
                          <span className="truncate font-semibold">
                            {ev.session.room || "—"}
                          </span>
                        </div>
                        {height >= 88 && (
                          <p className="truncate font-mono text-[9px] text-slate-600">
                            T: {ev.session.weeksRaw}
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
