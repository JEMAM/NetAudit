import { NextRequest, NextResponse } from "next/server";
import { cloudGetAudit } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const audit = cloudGetAudit(params.id);
  if (!audit) {
    return NextResponse.json({ detail: "Auditoria não encontrada." }, { status: 404 });
  }
  return NextResponse.json(audit);
}
