import { NextResponse } from "next/server";
import { cloudHealth } from "@/lib/cloud-store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(cloudHealth());
}
