import { NextResponse } from "next/server";
import { parentCookie } from "@/lib/parent-auth";
import { checkPin, createSession } from "@/lib/settings";

export const runtime = "nodejs";

const attempts = globalThis as unknown as { pinFails?: number; pinLockedUntil?: number };

export async function POST(request: Request) {
  if ((attempts.pinLockedUntil ?? 0) > Date.now()) {
    return NextResponse.json({ error: "Try again in a minute." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { pin?: string } | null;
  const ok = await checkPin(body?.pin ?? "");
  if (!ok) {
    attempts.pinFails = (attempts.pinFails ?? 0) + 1;
    if (attempts.pinFails >= 8) {
      attempts.pinLockedUntil = Date.now() + 60_000;
      attempts.pinFails = 0;
    }
    return NextResponse.json({ error: "That PIN did not match." }, { status: 401 });
  }
  attempts.pinFails = 0;
  const token = await createSession();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(parentCookie(token));
  return response;
}
