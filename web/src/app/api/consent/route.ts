import { NextRequest, NextResponse } from "next/server";
import { cloudAcceptConsent, cloudGetConsent } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const cookieAccepted = req.cookies.get("netaudit_consent")?.value === "1";
  const current = cloudGetConsent();
  if (cookieAccepted && !current.accepted) {
    return NextResponse.json({
      ...current,
      accepted: true,
      accepted_at: current.accepted_at || new Date().toISOString(),
    });
  }
  return NextResponse.json(current);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (!body.accepted) {
    return NextResponse.json(
      { detail: "É obrigatório aceitar os termos de uso autorizado." },
      { status: 400 }
    );
  }
  const consent = cloudAcceptConsent();
  const res = NextResponse.json(consent);
  res.cookies.set("netaudit_consent", "1", {
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    sameSite: "lax",
  });
  return res;
}
