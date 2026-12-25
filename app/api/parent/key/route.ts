import { NextResponse } from "next/server";
import { geminiStatus, validGeminiKey } from "@/lib/gemini";
import { parentUnlocked } from "@/lib/parent-auth";
import { clearStoredGeminiKey, saveStoredGeminiKey } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!(await parentUnlocked())) return NextResponse.json({ error: "locked" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { key?: string } | null;
  const key = body?.key?.trim() ?? "";
  if (!validGeminiKey(key)) {
    return NextResponse.json({ error: "Paste the Gemini API key." }, { status: 400 });
  }
  await saveStoredGeminiKey(key);
  const status = await geminiStatus();
  return NextResponse.json({ ok: true, configured: status.configured, source: status.source, hint: status.hint });
}

export async function DELETE() {
  if (!(await parentUnlocked())) return NextResponse.json({ error: "locked" }, { status: 401 });
  await clearStoredGeminiKey();
  const status = await geminiStatus();
  return NextResponse.json({ ok: true, configured: status.configured, source: status.source, hint: status.hint });
}
