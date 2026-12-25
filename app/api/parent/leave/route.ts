import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PARENT_COOKIE, markParentLeft } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST() {
  const jar = await cookies();
  await markParentLeft(jar.get(PARENT_COOKIE)?.value);
  return NextResponse.json({ ok: true });
}
