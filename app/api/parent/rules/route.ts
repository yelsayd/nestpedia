import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { geminiStatus } from "@/lib/gemini";
import { parentUnlocked } from "@/lib/parent-auth";
import { STARTER_SWITCHES, rulesAreActive } from "@/lib/rules";
import { loadRules, saveRules } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET() {
  if (!(await parentUnlocked())) return NextResponse.json({ error: "locked" }, { status: 401 });
  const rules = await loadRules();
  const gemini = await geminiStatus();
  const [searches, displays, reading, blocks] = await Promise.all([
    sql("select query, titles, created_at from search_log order by id desc limit 40"),
    sql("select title, wiki, revision_id, article_url, opened_at from display_log order by id desc limit 40"),
    sql("select wiki, title, seconds, updated_at from reading_time order by seconds desc limit 40"),
    sql("select title, wiki, revision_id, rules_version, reason, created_at from block_log order by id desc limit 40"),
  ]);
  return NextResponse.json({
    switches: rules.switches,
    custom: rules.custom,
    version: rules.version,
    rulesActive: rulesAreActive(rules),
    geminiConfigured: gemini.configured,
    geminiSource: gemini.source,
    geminiHint: gemini.hint,
    starter: STARTER_SWITCHES.map((item) => ({ id: item.id, label: item.label, rule: item.rule })),
    searches,
    displays,
    reading,
    blocks,
  });
}

export async function POST(request: Request) {
  if (!(await parentUnlocked())) return NextResponse.json({ error: "locked" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    switches?: Record<string, boolean>;
    custom?: string;
  } | null;
  const rules = await saveRules(body?.switches ?? {}, body?.custom ?? "");
  return NextResponse.json({ ok: true, version: rules.version, rulesActive: rulesAreActive(rules) });
}

export async function DELETE() {
  if (!(await parentUnlocked())) return NextResponse.json({ error: "locked" }, { status: 401 });
  await sql("delete from search_log");
  await sql("delete from display_log");
  await sql("delete from reading_time");
  await sql("delete from block_log");
  return NextResponse.json({ ok: true });
}
