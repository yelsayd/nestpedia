import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { emptySwitches, normalizeSwitches, type Rules } from "./rules";

type SettingsRow = {
  pin_salt: string | null;
  pin_hash: string | null;
  switches: Record<string, boolean> | string;
  custom_rules: string;
  rules_version: number;
};

function parseSwitches(value: SettingsRow["switches"]): Record<string, boolean> {
  if (typeof value === "string") {
    try {
      return normalizeSwitches(JSON.parse(value));
    } catch {
      return emptySwitches();
    }
  }
  return normalizeSwitches(value);
}

export async function loadRules(): Promise<Rules> {
  const rows = await sql<SettingsRow>("select pin_salt, pin_hash, switches, custom_rules, rules_version from settings where id = 1");
  const row = rows[0];
  if (!row) {
    await sql("insert into settings (id) values (1) on conflict (id) do nothing");
    return { switches: emptySwitches(), custom: "", version: 1 };
  }
  return {
    switches: parseSwitches(row.switches),
    custom: row.custom_rules ?? "",
    version: row.rules_version,
  };
}

export async function pinIsSet(): Promise<boolean> {
  const rows = await sql<{ pin_hash: string | null }>("select pin_hash from settings where id = 1");
  return Boolean(rows[0]?.pin_hash);
}

function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, salt, 32).toString("hex");
}

export function validPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

export async function setPin(pin: string): Promise<void> {
  if (!validPin(pin)) throw new Error("bad_pin");
  if (await pinIsSet()) throw new Error("pin_exists");
  const salt = randomBytes(16).toString("hex");
  await sql("update settings set pin_salt = $1, pin_hash = $2, updated_at = now() where id = 1", [
    salt,
    hashPin(pin, salt),
  ]);
}

export async function checkPin(pin: string): Promise<boolean> {
  const rows = await sql<{ pin_salt: string | null; pin_hash: string | null }>(
    "select pin_salt, pin_hash from settings where id = 1",
  );
  const row = rows[0];
  if (!row?.pin_salt || !row.pin_hash || !validPin(pin)) return false;
  const actual = Buffer.from(hashPin(pin, row.pin_salt), "hex");
  const expected = Buffer.from(row.pin_hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function saveRules(switches: Record<string, boolean>, custom: string): Promise<Rules> {
  const next = normalizeSwitches(switches);
  const text = custom.slice(0, 4000);
  await sql(
    "update settings set switches = $1::jsonb, custom_rules = $2, rules_version = rules_version + 1, updated_at = now() where id = 1",
    [JSON.stringify(next), text],
  );
  return loadRules();
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await sql(
    "insert into parent_sessions (token_hash, expires_at) values ($1, now() + interval '12 hours')",
    [hashToken(token)],
  );
  return token;
}

export async function sessionValid(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const rows = await sql<{ token_hash: string }>(
    `select token_hash from parent_sessions
     where token_hash = $1
       and expires_at > now()
       and (left_at is null or left_at > now() - interval '3 minutes')`,
    [hashToken(token)],
  );
  return rows.length > 0;
}

export async function markParentLeft(token: string | undefined): Promise<void> {
  if (!token) return;
  await sql(
    "update parent_sessions set left_at = coalesce(left_at, now()) where token_hash = $1 and expires_at > now()",
    [hashToken(token)],
  );
}

export async function markParentReturned(token: string | undefined): Promise<boolean> {
  if (!(await sessionValid(token))) return false;
  await sql("update parent_sessions set left_at = null where token_hash = $1", [hashToken(token!)]);
  return true;
}

export async function dropSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await sql("delete from parent_sessions where token_hash = $1", [hashToken(token)]);
}

export async function loadStoredGeminiKey(): Promise<string> {
  const rows = await sql<{ gemini_api_key: string | null }>(
    "select gemini_api_key from settings where id = 1",
  );
  return rows[0]?.gemini_api_key?.trim() ?? "";
}

export async function saveStoredGeminiKey(key: string): Promise<void> {
  await sql("update settings set gemini_api_key = $1, updated_at = now() where id = 1", [key]);
}

export async function clearStoredGeminiKey(): Promise<void> {
  await sql("update settings set gemini_api_key = null, updated_at = now() where id = 1");
}

export const PARENT_COOKIE = "nestpedia_parent";
