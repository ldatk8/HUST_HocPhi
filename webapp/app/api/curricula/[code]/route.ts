import { NextResponse } from "next/server";
import { getProgramCurriculum } from "@/lib/data/hust-data";

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  if (!code || code.length > 32) {
    return NextResponse.json(
      { error: "Mã chương trình đào tạo không hợp lệ" },
      { status: 400 }
    );
  }

  const curriculum = await getProgramCurriculum(code);
  if (!curriculum) {
    return NextResponse.json(
      { error: "Không tìm thấy chương trình đào tạo" },
      { status: 404 }
    );
  }

  return NextResponse.json(curriculum, {
    headers: {
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
