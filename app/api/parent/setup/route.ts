import { NextResponse } from "next/server";
import { parentCookie } from "@/lib/parent-auth";
import { createSession, setPin, validPin } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { pin?: string } | null;
  const pin = body?.pin ?? "";
  if (!validPin(pin)) return NextResponse.json({ error: "Use 4 to 8 digits." }, { status: 400 });
  try {
    await setPin(pin);
  } catch {
    return NextResponse.json({ error: "A PIN is already set." }, { status: 409 });
  }
  const token = await createSession();
  const response = NextResponse.json({ ok: true });
  response.cookies.set(parentCookie(token));
  return response;
}
