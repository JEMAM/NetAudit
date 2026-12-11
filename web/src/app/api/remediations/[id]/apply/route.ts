import { NextRequest, NextResponse } from "next/server";
import { cloudApplyRemediation } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const body = await req.json().catch(() => ({}));
  if (!body.confirmed || (body.confirmation_phrase || "").trim().toUpperCase() !== "CONFIRMO APLICAR") {
    return NextResponse.json(
      { detail: "Confirmação explícita obrigatória. Digite 'CONFIRMO APLICAR'." },
      { status: 400 }
    );
  }
  const res = cloudApplyRemediation(params.id, body.confirmation_phrase);
  if (!res) {
    return NextResponse.json(
      { detail: "Plano não encontrado ou sem comandos automatizados." },
      { status: 400 }
    );
  }
  return NextResponse.json(res);
}
