import { NextRequest, NextResponse } from "next/server";
import { cloudGetConsent, cloudListAudits, cloudStartAudit } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(cloudListAudits());
}

export async function POST(req: NextRequest) {
  if (!cloudGetConsent().accepted) {
    return NextResponse.json(
      { detail: "Aviso de uso autorizado ainda não confirmado pelo usuário." },
      { status: 403 }
    );
  }
  const body = await req.json().catch(() => ({}));
  const detail = cloudStartAudit(
    body.profile || "full",
    body.mock_profile || "default"
  );
  return NextResponse.json({ audit_id: detail.id, status: "running" });
}
