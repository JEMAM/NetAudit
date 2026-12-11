import { NextRequest, NextResponse } from "next/server";
import { cloudRollbackRemediation } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const res = cloudRollbackRemediation(params.id);
  if (!res) {
    return NextResponse.json(
      { detail: "Plano de remediação não encontrado." },
      { status: 404 }
    );
  }
  return NextResponse.json(res);
}
