export type SqlRow = Record<string, unknown>;

export type NativeBridge = {
  sql(text: string, params: unknown[]): Promise<SqlRow[]>;
  pinIsSet(): Promise<boolean>;
  setupPin(pin: string): Promise<{ ok: boolean; error?: string }>;
  unlockPin(pin: string): Promise<{ ok: boolean; error?: string; status?: number }>;
  lock(): Promise<void>;
  markLeft(): Promise<void>;
  markReturned(): Promise<boolean>;
  unlocked(): Promise<boolean>;
  geminiConfigured(): Promise<boolean>;
  geminiStatus(): Promise<{ configured: boolean; source: "parent" | "none"; hint: string }>;
  saveGeminiKey(key: string): Promise<{ ok: boolean; error?: string }>;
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
};

declare global {
  // eslint-disable-next-line no-var
  var NestpediaNative: NativeBridge | undefined;
  interface Window {
    NestpediaNative?: NativeBridge;
    nestpediaIpad?: boolean;
  }
}

export {};
