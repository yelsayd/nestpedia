import { Capacitor, registerPlugin } from "@capacitor/core";
import { createMockNative, installMockNative } from "./mock-native";
import type { NativeBridge } from "./types";

type BoolResult = { value: boolean };
type RowsResult = { rows: Record<string, unknown>[] };

const Nestpedia = registerPlugin<{
  sql(options: { text: string; params: unknown[] }): Promise<RowsResult>;
  pinIsSet(): Promise<BoolResult>;
  setupPin(options: { pin: string }): Promise<{ ok: boolean; error?: string }>;
  unlockPin(options: { pin: string }): Promise<{ ok: boolean; error?: string; status?: number }>;
  lock(): Promise<void>;
  markLeft(): Promise<void>;
  markReturned(): Promise<BoolResult>;
  unlocked(): Promise<BoolResult>;
  geminiConfigured(): Promise<BoolResult>;
  geminiStatus(): Promise<{ configured: boolean; source: "parent" | "none"; hint: string }>;
  saveGeminiKey(options: { key: string }): Promise<{ ok: boolean; error?: string }>;
  clearGeminiKey(): Promise<void>;
  judge(payload: {
    rules: unknown;
    title: string;
    wiki: string;
    revisionId: number;
    coreText: string;
  }): Promise<unknown>;
  wikiRequest(input: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }): Promise<{ status: number; headers: Record<string, string>; body: string }>;
}>("Nestpedia");

function capacitorBridge(): NativeBridge {
  return {
    sql: async (text, params) => (await Nestpedia.sql({ text, params })).rows,
    pinIsSet: async () => (await Nestpedia.pinIsSet()).value,
    setupPin: (pin) => Nestpedia.setupPin({ pin }),
    unlockPin: (pin) => Nestpedia.unlockPin({ pin }),
    lock: () => Nestpedia.lock(),
    markLeft: () => Nestpedia.markLeft(),
    markReturned: async () => (await Nestpedia.markReturned()).value,
    unlocked: async () => (await Nestpedia.unlocked()).value,
    geminiConfigured: async () => (await Nestpedia.geminiConfigured()).value,
    geminiStatus: () => Nestpedia.geminiStatus(),
    saveGeminiKey: (key) => Nestpedia.saveGeminiKey({ key }),
    clearGeminiKey: () => Nestpedia.clearGeminiKey(),
    judge: (payload) => Nestpedia.judge(payload),
    wikiRequest: (input) => Nestpedia.wikiRequest(input),
  };
}

export async function attachNative(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const bridge = capacitorBridge();
    globalThis.NestpediaNative = bridge;
    window.NestpediaNative = bridge;
    return;
  }
  installMockNative(createMockNative());
}
