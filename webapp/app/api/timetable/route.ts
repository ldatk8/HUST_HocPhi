import { NextResponse } from "next/server";
import { getDefaultTimetable } from "@/lib/data/hust-data";

export async function GET() {
  try {
    const dataset = await getDefaultTimetable();
    return NextResponse.json(dataset, {
      headers: {
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (err) {
    console.error("Failed to load default timetable:", err);
    return NextResponse.json(
      { error: "Không thể tải dữ liệu thời khóa biểu mặc định." },
      { status: 500 }
    );
  }
}
