import { setWikiHttp } from "../lib/wiki-http";
import { handleApi } from "./handle-api";
import { bridge } from "./sql";

export function installDeviceRuntime(): void {
  if (typeof window !== "undefined") window.nestpediaIpad = true;
  setWikiHttp(async (url, init) => {
    const headers: Record<string, string> = {};
    const raw = init?.headers;
    if (raw && !(raw instanceof Headers) && !Array.isArray(raw)) {
      for (const [key, value] of Object.entries(raw)) headers[key] = String(value);
    } else if (raw instanceof Headers) {
      raw.forEach((value, key) => {
        headers[key] = value;
      });
    }
    const result = await bridge().wikiRequest({
      url,
      method: init?.method,
      headers,
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    return new Response(result.body, { status: result.status, headers: result.headers });
  });

  const original = globalThis.fetch.bind(globalThis);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = new URL(url, "https://nestpedia.local");
    if (parsed.pathname.startsWith("/api/")) {
      const request = input instanceof Request ? input : new Request(parsed.toString(), init);
      return handleApi(request);
    }
    return original(input, init);
  };

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    navigator.sendBeacon = (url, data) => {
      const path = typeof url === "string" ? url : url.toString();
      void handleApi(
        new Request(new URL(path, "https://nestpedia.local").toString(), {
          method: "POST",
          body: data ?? null,
        }),
      );
      return true;
    };
  }
}
