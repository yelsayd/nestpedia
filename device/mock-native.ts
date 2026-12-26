import { emptySwitches } from "../lib/rules";
import { DEVICE_SCHEMA } from "./schema";
import type { NativeBridge, SqlRow } from "./types";

type Tables = {
  settings: SqlRow[];
  checked_articles: SqlRow[];
  search_log: SqlRow[];
  display_log: SqlRow[];
  reading_time: SqlRow[];
  block_log: SqlRow[];
};

function memoryDb(): Tables {
  return {
    settings: [{ id: 1, switches: JSON.stringify(emptySwitches()), custom_rules: "", rules_version: 1, updated_at: "" }],
    checked_articles: [],
    search_log: [],
    display_log: [],
    reading_time: [],
    block_log: [],
  };
}

function nextId(rows: SqlRow[]): number {
  return rows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
}

export function createMockNative(options?: {
  wiki?: NativeBridge["wikiRequest"];
  judge?: NativeBridge["judge"];
}): NativeBridge & {
  dump(): string;
  leftoverKey(hintSeed: string): void;
  simulateReinstall(): void;
} {
  let db = memoryDb();
  let pinSalt = "";
  let pinHash = "";
  let unlocked = false;
  let leftAt = 0;
  let fails = 0;
  let lockedUntil = 0;
  let geminiKey = "";
  let installMarker = true;

  async function hashPin(pin: string, salt: string): Promise<string> {
    const data = new TextEncoder().encode(`${salt}:${pin}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function pinIsSetNow(): boolean {
    return Boolean(pinHash);
  }

  function dropLeftoverSecretsIfFreshInstall(): void {
    if (installMarker) return;
    geminiKey = "";
    pinSalt = "";
    pinHash = "";
    unlocked = false;
    leftAt = 0;
    installMarker = true;
  }

  const native: NativeBridge & {
    dump(): string;
    leftoverKey(hintSeed: string): void;
    simulateReinstall(): void;
  } = {
    dump() {
      return JSON.stringify({ db, pinSet: pinIsSetNow(), unlocked, geminiConfigured: Boolean(geminiKey) });
    },
    leftoverKey(hintSeed: string) {
      geminiKey = hintSeed;
    },
    simulateReinstall() {
      db = memoryDb();
      pinSalt = "";
      pinHash = "";
      unlocked = false;
      leftAt = 0;
      fails = 0;
      lockedUntil = 0;
      installMarker = false;
      dropLeftoverSecretsIfFreshInstall();
    },
    async sql(text, params) {
      const sql = text.replace(/\s+/g, " ").trim();
      if (sql.startsWith("select switches, custom_rules, rules_version from settings")) {
        return db.settings.map((row) => ({
          switches: row.switches,
          custom_rules: row.custom_rules,
          rules_version: row.rules_version,
        }));
      }
      if (sql.startsWith("insert or ignore into settings")) {
        if (db.settings.length === 0) {
          db.settings.push({ id: 1, switches: JSON.stringify(emptySwitches()), custom_rules: "", rules_version: 1, updated_at: "" });
        }
        return [];
      }
      if (sql.startsWith("update settings set switches")) {
        const row = db.settings[0];
        row.switches = String(params[0] ?? "{}");
        row.custom_rules = String(params[1] ?? "");
        row.rules_version = Number(row.rules_version) + 1;
        row.updated_at = String(params[2] ?? "");
        return [];
      }
      if (sql.startsWith("select requested_title, resolved_title from checked_articles")) {
        return db.checked_articles
          .filter((row) => row.rules_key === params[0] && Number(row.blocked) === 1 && String(row.checked_at) > String(params[1]))
          .map((row) => ({ requested_title: row.requested_title, resolved_title: row.resolved_title }));
      }
      if (sql.includes("from checked_articles") && sql.includes("requested_title = $2")) {
        return db.checked_articles
          .filter((row) => row.rules_key === params[0] && row.requested_title === params[1])
          .sort((a, b) => String(b.checked_at).localeCompare(String(a.checked_at)))
          .slice(0, 1);
      }
      if (sql.startsWith("insert into checked_articles")) {
        const next = {
          rules_key: params[0],
          wiki: params[1],
          requested_title: params[2],
          resolved_title: params[3],
          revision_id: params[4],
          license_url: params[5],
          blocked: params[6],
          display_json: params[7],
          judgment_json: params[8],
          checked_at: params[9],
        };
        const index = db.checked_articles.findIndex(
          (row) => row.rules_key === next.rules_key && row.wiki === next.wiki && row.requested_title === next.requested_title,
        );
        if (index >= 0) db.checked_articles[index] = next;
        else db.checked_articles.push(next);
        return [];
      }
      if (sql.startsWith("insert into block_log")) {
        db.block_log.push({
          id: nextId(db.block_log),
          title: params[0],
          wiki: params[1],
          revision_id: params[2],
          rules_version: params[3],
          reason: params[4],
          created_at: params[5],
        });
        return [];
      }
      if (sql.startsWith("insert into display_log")) {
        db.display_log.push({
          id: nextId(db.display_log),
          title: params[0],
          wiki: params[1],
          revision_id: params[2],
          article_url: params[3],
          opened_at: params[4],
        });
        return [];
      }
      if (sql.startsWith("insert into search_log")) {
        db.search_log.push({
          id: nextId(db.search_log),
          query: params[0],
          titles: params[1],
          created_at: params[2],
        });
        return [];
      }
      if (sql.startsWith("insert into reading_time")) {
        const existing = db.reading_time.find((row) => row.wiki === params[0] && row.title === params[1]);
        if (existing) {
          existing.seconds = Number(existing.seconds) + Number(params[2]);
          existing.updated_at = params[3];
        } else {
          db.reading_time.push({ wiki: params[0], title: params[1], seconds: params[2], updated_at: params[3] });
        }
        return [];
      }
      if (sql.startsWith("select query, titles, created_at from search_log")) {
        return [...db.search_log].reverse().slice(0, 40);
      }
      if (sql.startsWith("select title, wiki, revision_id, article_url, opened_at from display_log")) {
        return [...db.display_log].reverse().slice(0, 40);
      }
      if (sql.startsWith("select wiki, title, seconds, updated_at from reading_time")) {
        return [...db.reading_time].sort((a, b) => Number(b.seconds) - Number(a.seconds)).slice(0, 40);
      }
      if (sql.startsWith("select title, wiki, revision_id, reason, created_at from block_log")) {
        return [...db.block_log].reverse().slice(0, 40);
      }
      if (sql.startsWith("delete from search_log")) {
        db.search_log = [];
        return [];
      }
      if (sql.startsWith("delete from display_log")) {
        db.display_log = [];
        return [];
      }
      if (sql.startsWith("delete from reading_time")) {
        db.reading_time = [];
        return [];
      }
      if (sql.startsWith("delete from block_log")) {
        db.block_log = [];
        return [];
      }
      if (sql.startsWith("create table") || sql.startsWith("insert or ignore")) return [];
      throw new Error(`unhandled sql: ${sql.slice(0, 80)}`);
    },
    async pinIsSet() {
      return pinIsSetNow();
    },
    async setupPin(pin) {
      if (!/^\d{4,8}$/.test(pin)) return { ok: false, error: "Use 4 to 8 digits." };
      if (pinIsSetNow()) return { ok: false, error: "A PIN is already set." };
      pinSalt = "salt";
      pinHash = await hashPin(pin, pinSalt);
      unlocked = true;
      return { ok: true };
    },
    async unlockPin(pin) {
      if (lockedUntil > Date.now()) return { ok: false, error: "Try again in a minute.", status: 429 };
      const ok = pinIsSetNow() && (await hashPin(pin, pinSalt)) === pinHash;
      if (!ok) {
        fails += 1;
        if (fails >= 8) {
          lockedUntil = Date.now() + 60_000;
          fails = 0;
        }
        return { ok: false, error: "That PIN did not match.", status: 401 };
      }
      fails = 0;
      unlocked = true;
      leftAt = 0;
      return { ok: true };
    },
    async lock() {
      unlocked = false;
      leftAt = 0;
    },
    async markLeft() {
      if (unlocked && !leftAt) leftAt = Date.now();
    },
    async markReturned() {
      if (!unlocked) return false;
      if (leftAt && Date.now() - leftAt > 3 * 60_000) {
        unlocked = false;
        return false;
      }
      leftAt = 0;
      return unlocked;
    },
    async unlocked() {
      if (!unlocked) return false;
      if (leftAt && Date.now() - leftAt > 3 * 60_000) {
        unlocked = false;
        return false;
      }
      return true;
    },
    async geminiConfigured() {
      return Boolean(geminiKey);
    },
    async geminiStatus() {
      if (!(await native.unlocked()) || !geminiKey) return { configured: Boolean(geminiKey), source: geminiKey ? "parent" : "none", hint: "" };
      return { configured: true, source: "parent", hint: geminiKey.slice(-4) };
    },
    async saveGeminiKey(key) {
      if (!(await native.unlocked())) return { ok: false, error: "locked" };
      geminiKey = key;
      return { ok: true };
    },
    async clearGeminiKey() {
      if (!(await native.unlocked())) return;
      geminiKey = "";
    },
    async judge(payload) {
      if (!geminiKey) throw new Error("missing_key");
      if (options?.judge) return options.judge(payload);
      return {
        rules_version: (payload.rules as { version: number }).version,
        revision_id: payload.revisionId,
        core_context: { verdict: "pass", reason: "ok" },
      };
    },
    async wikiRequest(input) {
      if (options?.wiki) return options.wiki(input);
      const url = new URL(input.url);
      if (url.hostname.endsWith("wikipedia.org") || url.hostname.endsWith("wikimedia.org")) {
        url.searchParams.set("origin", "*");
      }
      const response = await fetch(url, {
        method: input.method,
        headers: input.headers,
        body: input.body,
      });
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });
      return { status: response.status, headers, body: await response.text() };
    },
  };

  void DEVICE_SCHEMA;
  dropLeftoverSecretsIfFreshInstall();
  return native;
}

export function installMockNative(native: NativeBridge): void {
  globalThis.NestpediaNative = native;
  if (typeof window !== "undefined") window.NestpediaNative = native;
}
