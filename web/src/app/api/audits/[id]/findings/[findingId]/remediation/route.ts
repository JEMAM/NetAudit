import { NextRequest, NextResponse } from "next/server";
import { cloudGenerateRemediation } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string; findingId: string } }
) {
  const plan = cloudGenerateRemediation(params.id, Number(params.findingId));
  if (!plan) {
    return NextResponse.json(
      { detail: "Achado não encontrado para esta auditoria." },
      { status: 404 }
    );
  }
  return NextResponse.json(plan);
}
