import { NextResponse } from "next/server";
import { addReadingTime } from "@/lib/reader";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    wiki?: string;
    title?: string;
    seconds?: number;
  } | null;
  await addReadingTime(body?.wiki ?? "", body?.title ?? "", Number(body?.seconds ?? 0));
  return NextResponse.json({ ok: true });
}
