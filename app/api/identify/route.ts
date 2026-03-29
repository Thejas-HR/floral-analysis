import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { identifyResponseSchema } from "@/lib/identify-schema";
import type { IdentifiedFlower, IdentifyPayload } from "@/lib/types";

async function incrementScanCount() {
  try {
    if (!process.env.KV_REST_API_URL || !process.env.KV_REST_API_TOKEN) return;
    const { kv } = await import("@vercel/kv");
    await kv.incr("scan:total");
  } catch {
    // non-fatal — local dev won't have KV configured
  }
}

export const runtime = "nodejs";

const MAX_BYTES = 12 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const PROMPT = `You are a floral recognition subsystem. Analyze whether this image contains flowers or a bouquet.

Rules:
- First decide if the image clearly contains flowers/bouquet elements.
- If it does NOT contain flowers, set containsFlowers=false, flowers=[], and return a short polite rejectMessage asking user to upload a flower or bouquet image.
- One entry per species. If multiple stems share the same species, merge into one entry and set approximateCount to the number of visible stems or flower clusters.
- tag must be ALL CAPS, short (prefer genus such as ROSA or GYPSOPHILA).
- species is scientific name, mixed case.
- commonName is mixed case.
- confidence is a number from 0 to 100.
- regionHint: pick where that species is most prominent in the frame.
- If flowers exist but are unclear, keep containsFlowers=true and confidence lower.
- Output must match the JSON schema only. No prose.`;

function aggregateStats(flowers: IdentifiedFlower[]): { objects: number; species: number } {
  const species = flowers.length;
  let objects = 0;
  for (const f of flowers) {
    const c = f.approximateCount;
    objects += typeof c === "number" && c > 0 ? Math.round(c) : 1;
  }
  return { objects, species };
}

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "GEMINI_API_KEY not configured" }, { status: 503 });
  }

  const model = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = form.get("image");
  if (!file || !(file instanceof Blob)) {
    return NextResponse.json({ error: "Missing image field" }, { status: 400 });
  }

  const mime = file.type || "application/octet-stream";
  if (!ALLOWED.has(mime)) {
    return NextResponse.json({ error: "Unsupported media type" }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length === 0 || buf.length > MAX_BYTES) {
    return NextResponse.json({ error: "Invalid file size" }, { status: 400 });
  }

  const base64 = buf.toString("base64");

  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { text: PROMPT },
            { inlineData: { mimeType: mime, data: base64 } },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: identifyResponseSchema,
      },
    });

    const raw = response.text;
    if (!raw) {
      return NextResponse.json({ error: "Empty model response" }, { status: 502 });
    }

    const parsed = JSON.parse(raw) as IdentifyPayload;
    if (
      !parsed ||
      typeof parsed.containsFlowers !== "boolean" ||
      !Array.isArray(parsed.flowers)
    ) {
      return NextResponse.json({ error: "Malformed model output" }, { status: 502 });
    }

    if (!parsed.containsFlowers) {
      return NextResponse.json({
        containsFlowers: false,
        flowers: [],
        stats: { objects: 0, species: 0 },
        rejectMessage:
          parsed.rejectMessage?.trim() ||
          "Please upload a flower or bouquet image for analysis",
      });
    }

    const flowers: IdentifiedFlower[] = parsed.flowers.map((f) => ({
      tag: String(f.tag ?? "").toUpperCase(),
      species: String(f.species ?? ""),
      commonName: String(f.commonName ?? ""),
      confidence: Number(f.confidence),
      approximateCount:
        f.approximateCount != null ? Math.max(0, Math.round(Number(f.approximateCount))) : undefined,
      regionHint: f.regionHint,
    }));

    const stats = aggregateStats(flowers);

    // Increment global counter — fire-and-forget, non-blocking
    void incrementScanCount();

    return NextResponse.json({
      containsFlowers: true,
      flowers,
      stats,
      rejectMessage: undefined,
    });
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error ? e.message : "Identify failed";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
