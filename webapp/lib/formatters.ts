import type {
  CompletenessLevel,
  ProgramTier,
  SchoolCode,
} from "@/types/hust";

export const SCHOOL_LABELS: Record<
  SchoolCode,
  { short: string; full: string }
> = {
  soict: { short: "SoICT", full: "Trường CNTT & Truyền thông" },
  seee: { short: "SEEE", full: "Trường Điện – Điện tử" },
  sme: { short: "SME", full: "Trường Cơ khí" },
  scls: { short: "SCLS", full: "Trường Hóa & KH Sự sống" },
  sem: { short: "SEM", full: "Trường Kinh tế" },
  smse: { short: "SMSE", full: "Trường Vật liệu" },
  fami: { short: "FAMI", full: "Khoa Toán – Tin" },
  sep: { short: "SEP", full: "Khoa Vật lý Kỹ thuật" },
  fed: { short: "FED", full: "Khoa KH & CN Giáo dục" },
  sofl: { short: "SOFL", full: "Khoa Ngoại ngữ" },
};

export const TIER_META: Record<
  ProgramTier,
  { label: string; badgeClass: string; shortLabel: string }
> = {
  standard: {
    label: "Chương trình Chuẩn",
    shortLabel: "Chuẩn",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  elitech: {
    label: "Tiên tiến / ELITECH",
    shortLabel: "ELITECH",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  elitech_premium: {
    label: "ELITECH Đặc thù",
    shortLabel: "ELITECH Đặc thù",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  talent: {
    label: "Cử nhân Tài năng",
    shortLabel: "Tài năng",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  pfiev: {
    label: "Kỹ sư Việt–Pháp (PFIEV)",
    shortLabel: "PFIEV",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
  },
  dual_degree: {
    label: "Song bằng Quốc tế",
    shortLabel: "Song bằng",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
  },
  international: {
    label: "Liên kết Quốc tế",
    shortLabel: "Liên kết QT",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
  },
};

export const COMPLETENESS_META: Record<
  CompletenessLevel,
  { label: string; description: string; badgeClass: string }
> = {
  full_semester_plan: {
    label: "Đủ kế hoạch từng học kỳ",
    description: "Phân bổ chi tiết môn học theo từng học kỳ chuẩn",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  full_course_list: {
    label: "Đủ danh mục học phần",
    description: "Đầy đủ học phần theo khối kiến thức (chưa phân kỳ cố định)",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  blocks_and_core_courses: {
    label: "Khung khối kiến thức & lõi",
    description: "Gồm khối đại cương và các học phần cốt lõi chuyên ngành",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
};

const vndFormatter = new Intl.NumberFormat("vi-VN");

export function formatVnd(amount: number): string {
  if (!Number.isFinite(amount)) return "0 ₫";
  return `${vndFormatter.format(Math.round(amount))} ₫`;
}

export function formatMillions(amount: number): string {
  const millions = amount / 1_000_000;
  return Number.isInteger(millions)
    ? `${millions}`
    : millions.toFixed(1).replace(".", ",");
}

export function formatAnnualTuitionRange(
  minVnd: number,
  maxVnd: number
): string {
  if (minVnd <= 0 && maxVnd <= 0) return "Theo quy định hiện hành";
  if (minVnd === maxVnd) {
    return `~${formatMillions(minVnd)} triệu/năm`;
  }
  return `${formatMillions(minVnd)} – ${formatMillions(maxVnd)} triệu/năm`;
}

export function formatSemesterTuitionRange(
  minVnd: number,
  maxVnd: number
): string {
  if (minVnd <= 0 && maxVnd <= 0) return "—";
  if (minVnd === maxVnd) {
    return `~${formatMillions(minVnd)} triệu/kỳ`;
  }
  return `${formatMillions(minVnd)} – ${formatMillions(maxVnd)} triệu/kỳ`;
}

export function normalizeVietnameseSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function extractProgramIntro(overviewText: string): {
  intro: string;
  targetAudience: string;
} {
  if (!overviewText) return { intro: "", targetAudience: "" };
  const normalized = overviewText.replace(/\s+/g, " ").trim();

  const introMatch = normalized.match(
    /Giới thiệu\s+(.*?)(?=Đối tượng phù hợp|Hình thức xét tuyển|$)/i
  );
  const audienceMatch = normalized.match(
    /Đối tượng phù hợp\s+(.*?)(?=Hình thức xét tuyển|Chỉ tiêu tuyển sinh|$)/i
  );

  let intro = introMatch ? introMatch[1].trim() : "";
  const targetAudience = audienceMatch ? audienceMatch[1].trim() : "";

  if (!intro) {
    const fallbackMatch = normalized.match(
      /Học phí:\s*[^.]*?(?:triệu|đồng|năm|kỳ)\s+(.*?)(?=Đối tượng phù hợp|Hình thức xét tuyển|$)/i
    );
    intro = fallbackMatch ? fallbackMatch[1].trim() : normalized;
  }

  return {
    intro: intro.slice(0, 900),
    targetAudience: targetAudience.slice(0, 500),
  };
}

export function cleanCurriculumSummary(summaryText: string): string {
  if (!summaryText) return "";
  return summaryText
    .replace(/Chương trình đào tạo chi tiết:\s*XEM TẠI ĐÂY/gi, "")
    .replace(/Thông tin chi tiết chương trình đào tạo\s*-\s*XEM TẠI ĐÂY/gi, "")
    .replace(/Khung chương trình đào tạo chi tiết\s*-\s*XEM TẠI ĐÂY/gi, "")
    .replace(/;\s*/g, " · ")
    .replace(/\s+/g, " ")
    .trim();
}

export function explainTchpRuleLabel(tchpRule: string): string {
  switch (tchpRule) {
    case "military_education_package":
      return "GDQP-AN (không thu theo TCHP thông thường)";
    case "physical_education_1.5x":
      return "Giáo dục thể chất: cố định 1,5 TCHP/học phần";
    case "graduation_thesis_2.5x":
      return "ĐATN / TTTN: hệ số 2,5 × số TCHT";
    case "course_project_2.0x":
      return "Đồ án / Project môn học: hệ số 2,0 × số TCHT";
    case "internship_2.0x":
      return "Thực tập kỹ thuật / doanh nghiệp: hệ số 2,0 × số TCHT";
    case "specialized_lab_3.0x":
      return "Thí nghiệm chuyên ngành: hệ số 3,0 × số TCHT";
    case "hours_formula_1_1_1.5":
      return "Chuẩn Phụ lục II: LT×1,0 + BT×1,0 + TN/TH×1,5";
    case "credits_fallback_1.0x":
      return "Tạm tính theo hệ số 1,0 × số TCHT";
    default:
      return "Quy đổi TCHP theo QĐ 12006/QĐ-ĐHBK";
  }
}
