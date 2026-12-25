export interface CourseColorTheme {
  name: string;
  bg: string;
  border: string;
  text: string;
  chip: string;
  dot: string;
  ghost: string;
}

export const COURSE_PALETTE: CourseColorTheme[] = [
  {
    name: "Đỏ HUST",
    bg: "bg-rose-50/95",
    border: "border-rose-300",
    text: "text-rose-950",
    chip: "bg-rose-100 text-rose-800 border-rose-200",
    dot: "bg-[#c8102e]",
    ghost: "bg-rose-200/50 border-[#c8102e]",
  },
  {
    name: "Xanh dương",
    bg: "bg-sky-50/95",
    border: "border-sky-300",
    text: "text-sky-950",
    chip: "bg-sky-100 text-sky-800 border-sky-200",
    dot: "bg-sky-600",
    ghost: "bg-sky-200/50 border-sky-600",
  },
  {
    name: "Ngọc lục bảo",
    bg: "bg-emerald-50/95",
    border: "border-emerald-300",
    text: "text-emerald-950",
    chip: "bg-emerald-100 text-emerald-800 border-emerald-200",
    dot: "bg-emerald-600",
    ghost: "bg-emerald-200/50 border-emerald-600",
  },
  {
    name: "Vàng hổ phách",
    bg: "bg-amber-50/95",
    border: "border-amber-300",
    text: "text-amber-950",
    chip: "bg-amber-100 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
    ghost: "bg-amber-200/50 border-amber-500",
  },
  {
    name: "Tím",
    bg: "bg-violet-50/95",
    border: "border-violet-300",
    text: "text-violet-950",
    chip: "bg-violet-100 text-violet-800 border-violet-200",
    dot: "bg-violet-600",
    ghost: "bg-violet-200/50 border-violet-600",
  },
  {
    name: "Xanh cổ vịt",
    bg: "bg-teal-50/95",
    border: "border-teal-300",
    text: "text-teal-950",
    chip: "bg-teal-100 text-teal-800 border-teal-200",
    dot: "bg-teal-600",
    ghost: "bg-teal-200/50 border-teal-600",
  },
  {
    name: "Chàm",
    bg: "bg-indigo-50/95",
    border: "border-indigo-300",
    text: "text-indigo-950",
    chip: "bg-indigo-100 text-indigo-800 border-indigo-200",
    dot: "bg-indigo-600",
    ghost: "bg-indigo-200/50 border-indigo-600",
  },
  {
    name: "Cam",
    bg: "bg-orange-50/95",
    border: "border-orange-300",
    text: "text-orange-950",
    chip: "bg-orange-100 text-orange-800 border-orange-200",
    dot: "bg-orange-500",
    ghost: "bg-orange-200/50 border-orange-500",
  },
  {
    name: "Hồng tím",
    bg: "bg-fuchsia-50/95",
    border: "border-fuchsia-300",
    text: "text-fuchsia-950",
    chip: "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200",
    dot: "bg-fuchsia-600",
    ghost: "bg-fuchsia-200/50 border-fuchsia-600",
  },
  {
    name: "Xanh cốm",
    bg: "bg-lime-50/95",
    border: "border-lime-300",
    text: "text-lime-950",
    chip: "bg-lime-100 text-lime-800 border-lime-200",
    dot: "bg-lime-600",
    ghost: "bg-lime-200/50 border-lime-600",
  },
];

export function getCourseColor(colorIndex: number): CourseColorTheme {
  const safe = Math.abs(Math.round(colorIndex)) % COURSE_PALETTE.length;
  return COURSE_PALETTE[safe];
}

export const TIMETABLE_PLANS_STORAGE_KEY = "hust_helper_timetable_plans_v1";
export const ROADMAP_STORAGE_PREFIX = "hust_helper_roadmap_";
export const ROADMAP_STORAGE_SUFFIX = "_v1";

export function scanSavedRoadmapPrograms(): Record<string, Record<string, unknown>> {
  const found: Record<string, Record<string, unknown>> = {};
  if (typeof window === "undefined") return found;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (
        key.startsWith(ROADMAP_STORAGE_PREFIX) &&
        key.endsWith(ROADMAP_STORAGE_SUFFIX) &&
        !key.startsWith("hust_helper_roadmap_settings_")
      ) {
        const code = key
          .slice(ROADMAP_STORAGE_PREFIX.length, -ROADMAP_STORAGE_SUFFIX.length)
          .toUpperCase();
        if (!code) continue;
        const raw = window.localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          typeof parsed === "object" &&
          !Array.isArray(parsed) &&
          Object.keys(parsed).length > 0
        ) {
          found[code] = parsed as Record<string, unknown>;
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return found;
}

const IDB_NAME = "hust_helper_timetable_db";
const IDB_STORE = "custom_datasets";
const IDB_KEY = "uploaded_csv_v1";

function openTimetableDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveUploadedDatasetToCache<T>(payload: {
  fileName: string;
  uploadedAt: string;
  dataset: T;
}): Promise<boolean> {
  try {
    const db = await openTimetableDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadUploadedDatasetFromCache<T>(): Promise<{
  fileName: string;
  uploadedAt: string;
  dataset: T;
} | null> {
  try {
    const db = await openTimetableDb();
    const res = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return (res as { fileName: string; uploadedAt: string; dataset: T } | null) ?? null;
  } catch {
    return null;
  }
}

export async function clearUploadedDatasetCache(): Promise<void> {
  try {
    const db = await openTimetableDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
