import { NextResponse } from "next/server";
import { isMainspaceTitle } from "@/lib/article";
import { openArticle } from "@/lib/reader";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { title?: string } | null;
  const title = body?.title?.trim() ?? "";
  if (!title || !isMainspaceTitle(title)) {
    return NextResponse.json({ status: "unavailable" });
  }
  const result = await openArticle(title);
  if (result.status === "ready") return NextResponse.json(result);
  if (result.status === "needs_key" || result.status === "needs_rules") {
    return NextResponse.json({ status: result.status });
  }
  return NextResponse.json({ status: "unavailable" });
}
