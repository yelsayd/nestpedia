import type { NativeBridge, SqlRow } from "./types";

export function bridge(): NativeBridge {
  const native = globalThis.NestpediaNative ?? (typeof window !== "undefined" ? window.NestpediaNative : undefined);
  if (!native) throw new Error("native_missing");
  return native;
}

export async function sql<T = SqlRow>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await bridge().sql(text, params)) as T[];
}
