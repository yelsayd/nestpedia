import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PARENT_COOKIE, markParentReturned } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST() {
  const jar = await cookies();
  const ok = await markParentReturned(jar.get(PARENT_COOKIE)?.value);
  return NextResponse.json({ ok });
}
