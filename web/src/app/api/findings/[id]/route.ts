import { NextRequest, NextResponse } from "next/server";
import { cloudGetFinding } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const f = cloudGetFinding(Number(params.id));
  if (!f) {
    return NextResponse.json({ detail: "Achado não encontrado." }, { status: 404 });
  }
  return NextResponse.json(f);
}
