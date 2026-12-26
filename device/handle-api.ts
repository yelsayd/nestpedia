import { isMainspaceTitle } from "../lib/article";
import { rulesAreActive, STARTER_SWITCHES } from "../lib/rules";
import { searchTitles } from "../lib/wikipedia";
import { geminiConfigured, geminiStatus, validGeminiKey } from "./gemini";
import { addReadingTime, blockedTitles, openArticle, recordSearch } from "./reader";
import { loadRules, parentUnlocked, pinIsSet, saveRules, validPin } from "./settings";
import { bridge, sql } from "./sql";

type ApiResult = { status: number; body: unknown };

function json(body: unknown, status = 200): ApiResult {
  return { status, body };
}

export async function handleApi(request: Request): Promise<Response> {
  const url = new URL(request.url, "https://nestpedia.local");
  const result = await route(request, url);
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { "Content-Type": "application/json" },
  });
}

async function route(request: Request, url: URL): Promise<ApiResult> {
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === "/api/search" && method === "GET") {
    const query = url.searchParams.get("q")?.trim() ?? "";
    if (!query) return json({ titles: [] });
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
    return json({ titles });
  }

  if (path === "/api/open" && method === "POST") {
    const body = (await request.json().catch(() => null)) as { title?: string } | null;
    const title = body?.title?.trim() ?? "";
    if (!title || !isMainspaceTitle(title)) return json({ status: "unavailable" });
    const opened = await openArticle(title);
    if (opened.status === "ready") return json(opened);
    if (opened.status === "needs_key" || opened.status === "blocked") return json({ status: opened.status });
    return json({ status: "unavailable" });
  }

  if (path === "/api/reading" && method === "POST") {
    const body = (await request.json().catch(() => null)) as {
      wiki?: string;
      title?: string;
      seconds?: number;
    } | null;
    await addReadingTime(body?.wiki ?? "", body?.title ?? "", Number(body?.seconds ?? 0));
    return json({ ok: true });
  }

  if (path === "/api/parent/status" && method === "GET") {
    const rules = await loadRules();
    return json({
      pinSet: await pinIsSet(),
      unlocked: await parentUnlocked(),
      rulesActive: rulesAreActive(rules),
      geminiConfigured: await geminiConfigured(),
    });
  }

  if (path === "/api/parent/setup" && method === "POST") {
    const body = (await request.json().catch(() => null)) as { pin?: string } | null;
    const pin = body?.pin ?? "";
    if (!validPin(pin)) return json({ error: "Use 4 to 8 digits." }, 400);
    const saved = await bridge().setupPin(pin);
    if (!saved.ok) return json({ error: saved.error || "A PIN is already set." }, 409);
    return json({ ok: true });
  }

  if (path === "/api/parent/unlock" && method === "POST") {
    const body = (await request.json().catch(() => null)) as { pin?: string } | null;
    const unlocked = await bridge().unlockPin(body?.pin ?? "");
    if (!unlocked.ok) return json({ error: unlocked.error || "That PIN did not match." }, unlocked.status ?? 401);
    return json({ ok: true });
  }

  if (path === "/api/parent/lock" && method === "POST") {
    await bridge().lock();
    return json({ ok: true });
  }

  if (path === "/api/parent/leave" && method === "POST") {
    await bridge().markLeft();
    return json({ ok: true });
  }

  if (path === "/api/parent/resume" && method === "POST") {
    return json({ ok: await bridge().markReturned() });
  }

  if (path === "/api/parent/rules" && method === "GET") {
    if (!(await parentUnlocked())) return json({ error: "locked" }, 401);
    const rules = await loadRules();
    const gemini = await geminiStatus();
    const [searches, displays, reading, blocks] = await Promise.all([
      sql("select query, titles, created_at from search_log order by id desc limit 40"),
      sql("select title, wiki, revision_id, article_url, opened_at from display_log order by id desc limit 40"),
      sql("select wiki, title, seconds, updated_at from reading_time order by seconds desc limit 40"),
      sql("select title, wiki, revision_id, reason, created_at from block_log order by id desc limit 40"),
    ]);
    return json({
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

  if (path === "/api/parent/rules" && method === "POST") {
    if (!(await parentUnlocked())) return json({ error: "locked" }, 401);
    const body = (await request.json().catch(() => null)) as {
      switches?: Record<string, boolean>;
      custom?: string;
    } | null;
    const rules = await saveRules(body?.switches ?? {}, body?.custom ?? "");
    return json({ ok: true, version: rules.version, rulesActive: rulesAreActive(rules) });
  }

  if (path === "/api/parent/rules" && method === "DELETE") {
    if (!(await parentUnlocked())) return json({ error: "locked" }, 401);
    await sql("delete from search_log");
    await sql("delete from display_log");
    await sql("delete from reading_time");
    await sql("delete from block_log");
    return json({ ok: true });
  }

  if (path === "/api/parent/key" && method === "POST") {
    if (!(await parentUnlocked())) return json({ error: "locked" }, 401);
    const body = (await request.json().catch(() => null)) as { key?: string } | null;
    const key = body?.key?.trim() ?? "";
    if (!validGeminiKey(key)) return json({ error: "Paste the Gemini API key." }, 400);
    const saved = await bridge().saveGeminiKey(key);
    if (!saved.ok) return json({ error: saved.error || "The key was not saved." }, 400);
    const status = await geminiStatus();
    return json({ ok: true, configured: status.configured, source: status.source, hint: status.hint });
  }

  if (path === "/api/parent/key" && method === "DELETE") {
    if (!(await parentUnlocked())) return json({ error: "locked" }, 401);
    await bridge().clearGeminiKey();
    const status = await geminiStatus();
    return json({ ok: true, configured: status.configured, source: status.source, hint: status.hint });
  }

  return json({ error: "not_found" }, 404);
}
