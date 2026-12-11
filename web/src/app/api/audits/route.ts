import { NextRequest, NextResponse } from "next/server";
import {
  cloudEnsureAudit,
  cloudGetConsent,
  cloudListAudits,
  cloudStartAudit,
} from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

function readHistoryIds(req: NextRequest): string[] {
  try {
    const raw = req.cookies.get("netaudit_history")?.value;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function GET(req: NextRequest) {
  const ids = readHistoryIds(req);
  for (const id of ids) {
    if (id.startsWith("cld-")) {
      cloudEnsureAudit(id);
    }
  }
  return NextResponse.json(cloudListAudits());
}

export async function POST(req: NextRequest) {
  const cookieConsent = req.cookies.get("netaudit_consent")?.value === "1";
  if (!cookieConsent && !cloudGetConsent().accepted) {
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
  const existingIds = readHistoryIds(req);
  const updatedIds = [detail.id, ...existingIds.filter((x) => x !== detail.id)].slice(0, 15);
  const res = NextResponse.json({ audit_id: detail.id, status: "running" });
  res.cookies.set("netaudit_history", JSON.stringify(updatedIds), {
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    sameSite: "lax",
  });
  return res;
}
