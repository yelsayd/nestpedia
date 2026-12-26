import type { Judgment, Rules } from "../lib/rules";
import { bridge } from "./sql";

export async function geminiConfigured(): Promise<boolean> {
  return bridge().geminiConfigured();
}

export async function geminiStatus(): Promise<{
  configured: boolean;
  source: "parent" | "environment" | "none";
  hint: string;
}> {
  const status = await bridge().geminiStatus();
  return {
    configured: status.configured,
    source: status.configured ? "parent" : "none",
    hint: status.hint,
  };
}

export function validGeminiKey(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.length >= 20 && trimmed.length <= 200 && !/\s/.test(trimmed);
}

export async function judgeArticle(input: {
  rules: Rules;
  title: string;
  wiki: string;
  revisionId: number;
  coreText: string;
}): Promise<Judgment> {
  const judgment = await bridge().judge(input);
  return judgment as Judgment;
}
