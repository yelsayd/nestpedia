import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PARENT_COOKIE, dropSession } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST() {
  const jar = await cookies();
  await dropSession(jar.get(PARENT_COOKIE)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.set({ name: PARENT_COOKIE, value: "", path: "/", maxAge: 0 });
  return response;
}
