import { NextRequest, NextResponse } from "next/server";
import { cloudGetConfig, cloudUpdateConfig } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(cloudGetConfig());
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  return NextResponse.json(
    cloudUpdateConfig({
      allowed_scope: body.allowed_scope,
      mikrotik_host: body.mikrotik_host,
      mikrotik_port: body.mikrotik_port,
      mikrotik_transport: body.mikrotik_transport,
      mikrotik_username: body.mikrotik_username,
      mikrotik_password_masked: body.mikrotik_password ? "***MASKED***" : undefined,
      ollama_host: body.ollama_host,
      ollama_model: body.ollama_model,
      embed_model: body.embed_model,
      mock_mode: body.mock_mode,
    })
  );
}
