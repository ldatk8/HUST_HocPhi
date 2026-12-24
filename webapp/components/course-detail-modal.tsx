"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Building2,
  Calendar,
  ExternalLink,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import type { CourseBook, CourseDetail } from "@/types/hust";

export interface CourseModalBasicInfo {
  courseId: string;
  nameVi?: string;
  nameEn?: string;
  credits?: number;
  creditInfo?: string;
  tchp?: number;
  outlineUrl?: string;
  examWeight?: number | null;
}

interface CourseDetailModalProps {
  course: CourseModalBasicInfo | null;
  onClose: () => void;
}

const clientDetailCache = new Map<string, CourseDetail | null>();

function extractFileName(url: string): string {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").pop() || "Đề cương học phần";
    return decodeURIComponent(last);
  } catch {
    return url.split("/").pop() || "Đề cương học phần";
  }
}

function ExpandableText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = text.length > 340 || text.split("\n").length > 5;
  const shown = !isLong || expanded ? text : `${text.slice(0, 340).trimEnd()}…`;

  return (
    <div className="space-y-1">
      <div className="whitespace-pre-line text-xs leading-relaxed text-slate-700 sm:text-[13px]">
        {shown}
      </div>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="text-xs font-semibold text-[#c8102e] hover:underline"
        >
          {expanded ? "Thu gọn" : "Xem thêm"}
        </button>
      )}
    </div>
  );
}

function BookList({ title, books }: { title: string; books: CourseBook[] }) {
  if (books.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-slate-700">{title}</p>
      <ul className="space-y-1">
        {books.map((b, idx) => {
          const meta = [b.authors, b.year ? `(${b.year})` : "", b.publisher]
            .filter(Boolean)
            .join(" ");
          return (
            <li
              key={`${title}-${idx}-${b.title}`}
              className="flex items-start gap-1.5 text-xs text-slate-700"
            >
              <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
              <span>
                <span className="font-medium text-sky-800">{b.title}</span>
                {meta ? <span className="text-slate-500"> — {meta}</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CourseDetailModal({ course, onClose }: CourseDetailModalProps) {
  const courseId = course?.courseId?.trim().toUpperCase() || "";
  const [detail, setDetail] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!courseId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    if (clientDetailCache.has(courseId)) {
      const cached = clientDetailCache.get(courseId) ?? null;
      queueMicrotask(() => {
        setDetail(cached);
        setLoading(false);
      });
      return () => window.removeEventListener("keydown", onKeyDown);
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        setDetail(null);
        setLoading(true);
      }
    });

    fetch(`/api/courses/${encodeURIComponent(courseId)}`)
      .then((res) => (res.ok ? (res.json() as Promise<CourseDetail>) : null))
      .then((data) => {
        if (cancelled) return;
        clientDetailCache.set(courseId, data);
        setDetail(data);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setDetail(null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [courseId, onClose]);

  if (!course) return null;

  const titleVi = detail?.nameVi || course.nameVi || courseId;
  const titleEn = detail?.nameEn || course.nameEn || "";
  const creditInfo = detail?.creditInfo || course.creditInfo || "";
  const credits =
    course.credits !== undefined ? course.credits : detail?.credits;
  const examWeight =
    detail?.examWeight !== null && detail?.examWeight !== undefined
      ? detail.examWeight
      : course.examWeight;

  const syllabusUrls = detail?.syllabusUrls ?? [];
  const outlineUrls = detail?.outlineUrls ?? [];
  const fallbackOutline =
    syllabusUrls.length === 0 && outlineUrls.length === 0 && course.outlineUrl
      ? [course.outlineUrl]
      : [];
  const allDocUrls = Array.from(
    new Set([...syllabusUrls, ...outlineUrls, ...fallbackOutline])
  );

  const hasText = Boolean(
    detail &&
      (detail.resumeVi ||
        detail.resumeEn ||
        detail.descriptionVi ||
        detail.descriptionEn)
  );
  const hasBooks = Boolean(
    detail && (detail.textBooks.length > 0 || detail.refBooks.length > 0)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Thông tin học phần ${courseId}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-[#c8102e] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                {courseId}
              </span>
              {detail?.unitName && (
                <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                  <Building2 className="h-3 w-3 text-slate-400" />
                  {detail.unitName}
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 sm:text-lg">
              {titleVi}
            </h3>
            {titleEn && titleEn !== titleVi && (
              <p className="text-xs text-slate-500 sm:text-sm">{titleEn}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Quick Metadata Row */}
          <div className="flex flex-wrap gap-2 text-xs tabular-nums">
            {credits !== null && credits !== undefined && (
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-800">
                {credits} TCHT
              </span>
            )}
            {creditInfo && (
              <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono font-medium text-slate-700">
                {creditInfo}
              </span>
            )}
            {course.tchp !== undefined && (
              <span className="rounded-lg bg-rose-50 px-2.5 py-1 font-bold text-[#c8102e] ring-1 ring-rose-200">
                {course.tchp} TCHP
              </span>
            )}
            {detail?.ects !== null && detail?.ects !== undefined && detail.ects > 0 && (
              <span className="rounded-lg bg-sky-50 px-2.5 py-1 font-semibold text-sky-800 ring-1 ring-sky-200">
                {detail.ects} ECTS
              </span>
            )}
            {examWeight !== null && examWeight !== undefined && (
              <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 ring-1 ring-amber-200">
                Thi CK {Math.round(examWeight * 100)}%
              </span>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-[#c8102e]" />
              <span>Đang tải thông tin chi tiết học phần...</span>
            </div>
          ) : (
            <>
              {hasText ? (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {detail?.resumeVi && (
                    <div className="grid grid-cols-1 gap-1.5 p-3.5 sm:grid-cols-12 sm:gap-4">
                      <div className="text-xs font-bold text-slate-900 sm:col-span-4">
                        Mô tả tóm tắt học phần
                        <span className="block font-normal text-slate-500">
                          (Tiếng Việt)
                        </span>
                      </div>
                      <div className="sm:col-span-8">
                        <ExpandableText text={detail.resumeVi} />
                      </div>
                    </div>
                  )}
                  {detail?.resumeEn && (
                    <div className="grid grid-cols-1 gap-1.5 p-3.5 sm:grid-cols-12 sm:gap-4">
                      <div className="text-xs font-bold text-slate-900 sm:col-span-4">
                        Mô tả tóm tắt học phần
                        <span className="block font-normal text-slate-500">
                          (Tiếng Anh)
                        </span>
                      </div>
                      <div className="sm:col-span-8">
                        <ExpandableText text={detail.resumeEn} />
                      </div>
                    </div>
                  )}
                  {detail?.descriptionVi && (
                    <div className="grid grid-cols-1 gap-1.5 p-3.5 sm:grid-cols-12 sm:gap-4">
                      <div className="text-xs font-bold text-slate-900 sm:col-span-4">
                        Nội dung tóm tắt học phần
                        <span className="block font-normal text-slate-500">
                          (Tiếng Việt)
                        </span>
                      </div>
                      <div className="sm:col-span-8">
                        <ExpandableText text={detail.descriptionVi} />
                      </div>
                    </div>
                  )}
                  {detail?.descriptionEn && (
                    <div className="grid grid-cols-1 gap-1.5 p-3.5 sm:grid-cols-12 sm:gap-4">
                      <div className="text-xs font-bold text-slate-900 sm:col-span-4">
                        Nội dung tóm tắt học phần
                        <span className="block font-normal text-slate-500">
                          (Tiếng Anh)
                        </span>
                      </div>
                      <div className="sm:col-span-8">
                        <ExpandableText text={detail.descriptionEn} />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                  Chưa có mô tả tóm tắt chi tiết từ hệ thống HUST cho học phần{" "}
                  <strong>{courseId}</strong>.
                </div>
              )}

              {/* Syllabus & Textbooks */}
              {(allDocUrls.length > 0 || hasBooks) && (
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-900">
                      Đề cương chi tiết học phần
                    </h4>
                    {allDocUrls.length > 0 ? (
                      <ul className="space-y-1.5">
                        {allDocUrls.map((url) => (
                          <li key={url}>
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:border-[#c8102e] hover:text-[#c8102e]"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">
                                {extractFileName(url)}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Chưa có tệp đề cương trực tuyến.
                      </p>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-slate-900">
                      Sách giáo trình, sách tham khảo
                    </h4>
                    {hasBooks ? (
                      <div className="space-y-2.5">
                        <BookList
                          title="Sách giáo trình"
                          books={detail?.textBooks ?? []}
                        />
                        <BookList
                          title="Sách tham khảo"
                          books={detail?.refBooks ?? []}
                        />
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Chưa có danh mục sách giáo trình / tham khảo.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Recent Semesters */}
              {detail?.lastSemesters && detail.lastSemesters.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <Calendar className="h-3.5 w-3.5" />
                  <span className="font-semibold text-slate-600">
                    Kỳ mở lớp gần đây:
                  </span>
                  {detail.lastSemesters.map((sem) => (
                    <span
                      key={sem}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-medium text-slate-700"
                    >
                      {sem}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
