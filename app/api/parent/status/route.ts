import { NextResponse } from "next/server";
import { geminiConfigured } from "@/lib/gemini";

import { parentUnlocked } from "@/lib/parent-auth";
import { rulesAreActive } from "@/lib/rules";
import { loadRules, pinIsSet } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET() {
  const rules = await loadRules();
  return NextResponse.json({
    pinSet: await pinIsSet(),
    unlocked: await parentUnlocked(),
    rulesActive: rulesAreActive(rules),
    geminiConfigured: await geminiConfigured(),
  });
}
