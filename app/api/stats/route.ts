import { NextResponse } from "next/server";

export const runtime = "nodejs";

async function getKv() {
  if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) {
    return null;
  }
  const { kv } = await import("@vercel/kv");
  return kv;
}

export async function GET() {
  try {
    const kv = await getKv();
    if (!kv) {
      return NextResponse.json({ totalScans: 0, configured: false });
    }
    const raw = await kv.get<number>("scan:total");
    const totalScans = typeof raw === "number" ? raw : 0;
    return NextResponse.json({ totalScans, configured: true });
  } catch (e) {
    console.error("stats error", e);
    return NextResponse.json({ totalScans: 0, configured: false });
  }
}
