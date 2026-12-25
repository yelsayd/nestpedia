import { NextResponse } from "next/server";
import { blockedTitles, recordSearch } from "@/lib/reader";
import { loadRules } from "@/lib/settings";
import { searchTitles } from "@/lib/wikipedia";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (!query) return NextResponse.json({ titles: [] });
  const hits = await searchTitles(query);
  const rules = await loadRules();
  const blocked = await blockedTitles(
    hits.flatMap((hit) => [hit.title, hit.key]),
    rules,
  );
  const titles = hits
    .filter((hit) => !blocked.has(hit.title) && !blocked.has(hit.key))
    .map((hit) => ({ title: hit.title, key: hit.key }));
  await recordSearch(
    query,
    titles.map((item) => item.title),
  );
  return NextResponse.json({ titles });
}
