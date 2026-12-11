import { NextRequest, NextResponse } from "next/server";
import { cloudGetFinding } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  let latestAuditId: string | undefined;
  try {
    const raw = req.cookies.get("netaudit_history")?.value;
    if (raw) {
      const ids = JSON.parse(raw);
      if (Array.isArray(ids) && ids.length > 0) {
        latestAuditId = ids[0];
      }
    }
  } catch {}
  const f = cloudGetFinding(Number(params.id), latestAuditId);
  if (!f) {
    return NextResponse.json({ detail: "Achado não encontrado." }, { status: 404 });
  }
  return NextResponse.json(f);
}
