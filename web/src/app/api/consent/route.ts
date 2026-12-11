import { NextRequest, NextResponse } from "next/server";
import { cloudAcceptConsent, cloudGetConsent } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(cloudGetConsent());
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (!body.accepted) {
    return NextResponse.json(
      { detail: "É obrigatório aceitar os termos de uso autorizado." },
      { status: 400 }
    );
  }
  return NextResponse.json(cloudAcceptConsent());
}
