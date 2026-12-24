import { NextResponse } from "next/server";
import { getCourseDetail } from "@/lib/data/hust-data";

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  if (!code || code.length > 24) {
    return NextResponse.json(
      { error: "Mã học phần không hợp lệ" },
      { status: 400 }
    );
  }

  const detail = await getCourseDetail(code);
  if (!detail) {
    return NextResponse.json(
      { error: "Chưa có dữ liệu chi tiết cho học phần này" },
      { status: 404 }
    );
  }

  return NextResponse.json(detail, {
    headers: {
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
