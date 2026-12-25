"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Loader2,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import {
  buildCustomTimetableClass,
  formatDayLabel,
  formatMinutesToClock,
  generateAutoSchedules,
  hustPeriodToTimeRange,
  parseTimeRangeToMinutes,
} from "@/lib/calculators/timetable";
import type {
  AutoScheduleResult,
  CustomTimetableCourseInput,
  TimetableClass,
  TimetableCourseEntry,
} from "@/types/hust";

interface CustomClassModalProps {
  open: boolean;
  prefillCourse?: {
    courseId: string;
    courseNameVi: string;
    credits: number;
  } | null;
  onClose: () => void;
  onSubmit: (cls: TimetableClass, courseEntry: { courseId: string; nameVi: string; credits: number }) => void;
}

interface DraftSession {
  id: string;
  dayOfWeek: number;
  mode: "period" | "clock";
  shift: "Sáng" | "Chiều";
  startPeriod: number;
  endPeriod: number;
  clockRange: string;
  weeksRaw: string;
  room: string;
}

const DEFAULT_WEEKS = "22,25-31,33-40";

export function CustomClassModal({
  open,
  prefillCourse,
  onClose,
  onSubmit,
}: CustomClassModalProps) {
  const [courseId, setCourseId] = useState("");
  const [courseNameVi, setCourseNameVi] = useState("");
  const [credits, setCredits] = useState("3");
  const [classId, setClassId] = useState("");
  const [classType, setClassType] = useState("LT+BT");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<DraftSession[]>([
    {
      id: "s1",
      dayOfWeek: 2,
      mode: "period",
      shift: "Sáng",
      startPeriod: 1,
      endPeriod: 3,
      clockRange: "06:45-09:10",
      weeksRaw: DEFAULT_WEEKS,
      room: "",
    },
  ]);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setCourseId(prefillCourse?.courseId ?? "");
      setCourseNameVi(prefillCourse?.courseNameVi ?? "");
      setCredits(prefillCourse ? String(prefillCourse.credits || 3) : "3");
      setClassId(`TC-${Math.floor(100000 + Math.random() * 899999)}`);
      setClassType("LT+BT");
      setNote("");
      setError(null);
      setSessions([
        {
          id: "s1",
          dayOfWeek: 2,
          mode: "period",
          shift: "Sáng",
          startPeriod: 1,
          endPeriod: 3,
          clockRange: "06:45-09:10",
          weeksRaw: DEFAULT_WEEKS,
          room: "",
        },
      ]);
    });
  }, [open, prefillCourse]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function addSession() {
    setSessions((prev) => [
      ...prev,
      {
        id: `s-${Date.now()}`,
        dayOfWeek: 4,
        mode: "period",
        shift: "Sáng",
        startPeriod: 4,
        endPeriod: 6,
        clockRange: "09:20-11:45",
        weeksRaw: DEFAULT_WEEKS,
        room: "",
      },
    ]);
  }

  function updateSession(id: string, patch: Partial<DraftSession>) {
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  }

  function removeSession(id: string) {
    setSessions((prev) => prev.filter((s) => s.id !== id));
  }

  function handleSave() {
    const cleanCode = courseId.trim().toUpperCase();
    const cleanName = courseNameVi.trim();
    if (!cleanCode) {
      setError("Vui lòng nhập Mã học phần (ví dụ: IT3011, MI1114...).");
      return;
    }
    if (!cleanName) {
      setError("Vui lòng nhập Tên học phần.");
      return;
    }

    const builtSessions: CustomTimetableCourseInput["sessions"] = [];
    for (const s of sessions) {
      if (s.mode === "period") {
        const mapped = hustPeriodToTimeRange(
          s.shift,
          s.startPeriod,
          Math.max(s.startPeriod, s.endPeriod)
        );
        builtSessions.push({
          dayOfWeek: s.dayOfWeek,
          startMinutes: mapped.startMinutes,
          endMinutes: mapped.endMinutes,
          weeksRaw: s.weeksRaw.trim() || DEFAULT_WEEKS,
          room: s.room.trim(),
          shift: s.shift,
          startPeriod: s.startPeriod,
          endPeriod: Math.max(s.startPeriod, s.endPeriod),
        });
      } else {
        const parsed = parseTimeRangeToMinutes(s.clockRange);
        if (!parsed) {
          setError(
            `Giờ học "${s.clockRange}" chưa đúng định dạng (VD: 06:45-09:10 hoặc 1800-2030).`
          );
          return;
        }
        builtSessions.push({
          dayOfWeek: s.dayOfWeek,
          startMinutes: parsed.startMinutes,
          endMinutes: parsed.endMinutes,
          weeksRaw: s.weeksRaw.trim() || DEFAULT_WEEKS,
          room: s.room.trim(),
        });
      }
    }

    const numCredits = Math.max(0, Number(credits) || 0);
    const customCls = buildCustomTimetableClass({
      courseId: cleanCode,
      courseNameVi: cleanName,
      credits: numCredits,
      classId: classId.trim(),
      classType,
      room: sessions[0]?.room?.trim() ?? "",
      note,
      sessions: builtSessions,
    });

    onSubmit(customCls, {
      courseId: cleanCode,
      nameVi: cleanName,
      credits: numCredits,
    });
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tự thêm môn hoặc mã lớp thủ công"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Tự thêm môn / mã lớp ngoài dữ liệu
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Dùng khi CTĐT thiếu môn, dữ liệu TKB chưa cập nhật hoặc bạn muốn xếp thử lịch riêng.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="custom-course-id" className="mb-1 block text-xs font-semibold text-slate-700">
                Mã học phần *
              </label>
              <input
                id="custom-course-id"
                type="text"
                value={courseId}
                onChange={(e) => setCourseId(e.target.value.toUpperCase())}
                placeholder="VD: IT4552"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="custom-course-name" className="mb-1 block text-xs font-semibold text-slate-700">
                Tên học phần *
              </label>
              <input
                id="custom-course-name"
                type="text"
                value={courseNameVi}
                onChange={(e) => setCourseNameVi(e.target.value)}
                placeholder="VD: Lập trình mạng nâng cao"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="custom-class-id" className="mb-1 block text-xs font-semibold text-slate-700">
                Mã lớp
              </label>
              <input
                id="custom-class-id"
                type="text"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                placeholder="VD: 189999"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="custom-class-type" className="mb-1 block text-xs font-semibold text-slate-700">
                Loại lớp
              </label>
              <select
                id="custom-class-type"
                value={classType}
                onChange={(e) => setClassType(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
              >
                {["LT+BT", "LT", "BT", "TN", "TH", "ĐA", "TT", "ĐATN", "Khác"].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="custom-credits" className="mb-1 block text-xs font-semibold text-slate-700">
                Số tín chỉ (TCHT)
              </label>
              <input
                id="custom-credits"
                type="number"
                min="0"
                max="15"
                step="0.5"
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="custom-note" className="mb-1 block text-xs font-semibold text-slate-700">
              Ghi chú (tùy chọn)
            </label>
            <input
              id="custom-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Lớp mở bổ sung, giảng viên ABC..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#c8102e] focus:ring-2 focus:ring-[#c8102e]/15 focus:outline-none"
            />
          </div>

          {/* Sessions */}
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Buổi học trong tuần ({sessions.length})
              </span>
              <button
                type="button"
                onClick={addSession}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#c8102e] hover:bg-rose-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm buổi</span>
              </button>
            </div>

            {sessions.length === 0 && (
              <p className="text-xs text-slate-500">
                Không có buổi cố định (phù hợp cho Đồ án / Thực tập).
              </p>
            )}

            {sessions.map((s, idx) => (
              <div
                key={s.id}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600">
                    Buổi #{idx + 1}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateSession(s.id, { mode: "period" })}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        s.mode === "period"
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      Theo tiết HUST
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSession(s.id, { mode: "clock" })}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        s.mode === "clock"
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      Nhập giờ tự do
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSession(s.id)}
                      aria-label={`Xóa buổi ${idx + 1}`}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <select
                    aria-label="Thứ học"
                    value={s.dayOfWeek}
                    onChange={(e) =>
                      updateSession(s.id, { dayOfWeek: Number(e.target.value) })
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#c8102e] focus:outline-none"
                  >
                    {[2, 3, 4, 5, 6, 7, 8].map((d) => (
                      <option key={d} value={d}>
                        {formatDayLabel(d)}
                      </option>
                    ))}
                  </select>

                  {s.mode === "period" ? (
                    <>
                      <select
                        aria-label="Kíp học"
                        value={s.shift}
                        onChange={(e) =>
                          updateSession(s.id, {
                            shift: e.target.value as "Sáng" | "Chiều",
                          })
                        }
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#c8102e] focus:outline-none"
                      >
                        <option value="Sáng">Kíp Sáng</option>
                        <option value="Chiều">Kíp Chiều</option>
                      </select>
                      <div className="flex items-center gap-1 sm:col-span-2">
                        <span className="text-[11px] text-slate-500">Tiết</span>
                        <select
                          aria-label="Tiết bắt đầu"
                          value={s.startPeriod}
                          onChange={(e) => {
                            const sp = Number(e.target.value);
                            updateSession(s.id, {
                              startPeriod: sp,
                              endPeriod: Math.max(sp, s.endPeriod),
                            });
                          }}
                          className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                        >
                          {[1, 2, 3, 4, 5, 6].map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <span className="text-xs text-slate-400">→</span>
                        <select
                          aria-label="Tiết kết thúc"
                          value={s.endPeriod}
                          onChange={(e) =>
                            updateSession(s.id, {
                              endPeriod: Number(e.target.value),
                            })
                          }
                          className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                        >
                          {[1, 2, 3, 4, 5, 6]
                            .filter((p) => p >= s.startPeriod)
                            .map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                        </select>
                        <span className="ml-1 font-mono text-[10px] text-slate-500">
                          {(() => {
                            const r = hustPeriodToTimeRange(s.shift, s.startPeriod, s.endPeriod);
                            return `${formatMinutesToClock(r.startMinutes)}–${formatMinutesToClock(r.endMinutes)}`;
                          })()}
                        </span>
                      </div>
                    </>
                  ) : (
                    <input
                      type="text"
                      aria-label="Khung giờ học"
                      value={s.clockRange}
                      onChange={(e) =>
                        updateSession(s.id, { clockRange: e.target.value })
                      }
                      placeholder="VD: 18:00-20:30"
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs sm:col-span-3 focus:border-[#c8102e] focus:outline-none"
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label="Tuần học"
                    value={s.weeksRaw}
                    onChange={(e) =>
                      updateSession(s.id, { weeksRaw: e.target.value })
                    }
                    placeholder="Tuần học (VD: 22,25-31,33-40)"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-[#c8102e] focus:outline-none"
                  />
                  <input
                    type="text"
                    aria-label="Phòng học"
                    value={s.room}
                    onChange={(e) =>
                      updateSession(s.id, { room: e.target.value })
                    }
                    placeholder="Phòng (VD: D9-301)"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-[#c8102e] focus:outline-none"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#c8102e] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#9e0b22]"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm vào TKB</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface AutoSchedulerModalProps {
  open: boolean;
  courses: TimetableCourseEntry[];
  classesByCourse: Record<string, TimetableClass[]>;
  pinnedClassIds: Set<string>;
  defaultProgramFilter: string;
  programTypes: string[];
  onClose: () => void;
  onApply: (classIds: string[]) => void;
}

export function AutoSchedulerModal({
  open,
  courses,
  classesByCourse,
  pinnedClassIds,
  defaultProgramFilter,
  programTypes,
  onClose,
  onApply,
}: AutoSchedulerModalProps) {
  const [programFilter, setProgramFilter] = useState(defaultProgramFilter || "ALL");
  const [excludeFullOrClosed, setExcludeFullOrClosed] = useState(true);
  const [preferFreeDays, setPreferFreeDays] = useState(true);
  const [preferCompactSlots, setPreferCompactSlots] = useState(true);
  const [shiftPref, setShiftPref] = useState<"none" | "morning" | "afternoon">("none");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<AutoScheduleResult[] | null>(null);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setProgramFilter(defaultProgramFilter || "ALL");
      setResults(null);
    });
  }, [open, defaultProgramFilter]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function runGenerator() {
    setRunning(true);
    setTimeout(() => {
      const courseIds = courses
        .map((c) => c.courseId)
        .filter((cid) => (classesByCourse[cid]?.length ?? 0) > 0);
      const res = generateAutoSchedules({
        courseIds,
        classesByCourse,
        pinnedClassIds: Array.from(pinnedClassIds),
        programFilter,
        excludeFullOrClosed,
        preferFreeDays,
        preferCompactSlots,
        preferMorning: shiftPref === "morning",
        preferAfternoon: shiftPref === "afternoon",
        maxResults: 5,
      });
      setResults(res);
      setRunning(false);
    }, 20);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tự động gợi ý thời khóa biểu"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#c8102e]">
              <Wand2 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Tự động gợi ý TKB không trùng lịch
              </h2>
              <p className="text-xs text-slate-500">
                Đang xét {courses.length} môn học
                {pinnedClassIds.size > 0
                  ? ` · Giữ cố định ${pinnedClassIds.size} lớp đã ghim`
                  : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Options */}
        <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="auto-prog" className="mb-1 block text-xs font-semibold text-slate-700">
                Hệ đào tạo ưu tiên (Mã_QL)
              </label>
              <select
                id="auto-prog"
                value={programFilter}
                onChange={(e) => setProgramFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-[#c8102e] focus:outline-none"
              >
                <option value="ALL">Tất cả hệ</option>
                {programTypes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="auto-shift" className="mb-1 block text-xs font-semibold text-slate-700">
                Ưu tiên buổi học
              </label>
              <select
                id="auto-shift"
                value={shiftPref}
                onChange={(e) =>
                  setShiftPref(e.target.value as "none" | "morning" | "afternoon")
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-[#c8102e] focus:outline-none"
              >
                <option value="none">Cân bằng Sáng / Chiều</option>
                <option value="morning">Ưu tiên học Sáng (nghỉ chiều)</option>
                <option value="afternoon">Ưu tiên học Chiều (ngủ sáng)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-700">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={excludeFullOrClosed}
                onChange={(e) => setExcludeFullOrClosed(e.target.checked)}
                className="accent-[#c8102e]"
              />
              <span>Bỏ qua lớp đầy / kết thúc ĐK / hủy</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={preferFreeDays}
                onChange={(e) => setPreferFreeDays(e.target.checked)}
                className="accent-[#c8102e]"
              />
              <span>Ít ngày lên trường nhất</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={preferCompactSlots}
                onChange={(e) => setPreferCompactSlots(e.target.checked)}
                className="accent-[#c8102e]"
              />
              <span>Hạn chế khe trống chờ giữa ca</span>
            </label>
          </div>

          <button
            type="button"
            disabled={running || courses.length === 0}
            onClick={runGenerator}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#c8102e] px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#9e0b22] disabled:opacity-50"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>{running ? "Đang tính phương án..." : "Sinh gợi ý TKB tối ưu"}</span>
          </button>
        </div>

        {/* Results */}
        {results !== null && (
          <div className="mt-4 space-y-2.5">
            {results.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                Không tìm thấy tổ hợp nào hoàn toàn không trùng lịch với bộ lọc hiện tại. Hãy thử tắt
                &ldquo;Bỏ qua lớp đầy / kết thúc ĐK&rdquo;, chuyển hệ đào tạo sang{" "}
                <strong>Tất cả hệ</strong> hoặc bỏ ghim bớt lớp.
              </div>
            ) : (
              results.map((r, idx) => (
                <div
                  key={`plan-${idx}`}
                  className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                        Gợi ý #{idx + 1}
                      </span>
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {r.activeDays.length} ngày/tuần (
                        {r.activeDays.map((d) => (d === 8 ? "CN" : `T${d}`)).join(", ")})
                      </span>
                      <span className="rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                        {r.morningSessions} sáng · {r.afternoonSessions} chiều
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Chờ trống: {r.totalGapMinutes} phút
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {r.classes.map((c) => (
                        <span
                          key={c.classId}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700"
                        >
                          {pinnedClassIds.has(c.classId) && (
                            <Pin className="h-2.5 w-2.5 text-[#c8102e]" />
                          )}
                          {c.courseId}: {c.classId}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onApply(r.classIds);
                      onClose();
                    }}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Áp dụng</span>
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
