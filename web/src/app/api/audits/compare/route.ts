import { NextRequest, NextResponse } from "next/server";
import { cloudCompareAudits } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const a = req.nextUrl.searchParams.get("a") || "";
  const b = req.nextUrl.searchParams.get("b") || "";
  const comp = cloudCompareAudits(a, b);
  if (!comp) {
    return NextResponse.json(
      { detail: "Uma ou ambas as auditorias não foram encontradas." },
      { status: 404 }
    );
  }
  return NextResponse.json(comp);
}
