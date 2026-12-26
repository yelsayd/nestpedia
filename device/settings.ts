import { emptySwitches, normalizeSwitches, type Rules } from "../lib/rules";
import { bridge, sql } from "./sql";

type SettingsRow = {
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
  const rows = await sql<SettingsRow>("select switches, custom_rules, rules_version from settings where id = 1");
  const row = rows[0];
  if (!row) {
    await sql("insert or ignore into settings (id, updated_at) values (1, '')");
    return { switches: emptySwitches(), custom: "", version: 1 };
  }
  return {
    switches: parseSwitches(row.switches),
    custom: row.custom_rules ?? "",
    version: Number(row.rules_version) || 1,
  };
}

export async function pinIsSet(): Promise<boolean> {
  return bridge().pinIsSet();
}

export function validPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

export async function saveRules(switches: Record<string, boolean>, custom: string): Promise<Rules> {
  const next = normalizeSwitches(switches);
  const text = custom.slice(0, 4000);
  await sql(
    "update settings set switches = $1, custom_rules = $2, rules_version = rules_version + 1, updated_at = $3 where id = 1",
    [JSON.stringify(next), text, new Date().toISOString()],
  );
  return loadRules();
}

export async function parentUnlocked(): Promise<boolean> {
  return bridge().unlocked();
}

export const PARENT_COOKIE = "nestpedia_parent";
