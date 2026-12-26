export const WIKI_USER_AGENT =
  "NestpediaReader/0.1 (local family reader; contact yelsayed@pm.me)";

export type WikiHttp = (url: string, init?: RequestInit) => Promise<Response>;

let impl: WikiHttp = (url, init) => fetch(url, init);

export function setWikiHttp(next: WikiHttp): void {
  impl = next;
}

export function wikiHttp(url: string, init?: RequestInit): Promise<Response> {
  return impl(url, init);
}

export function wikiUserAgent(): string {
  if (typeof process !== "undefined" && process.env?.WIKIMEDIA_USER_AGENT?.trim()) {
    return process.env.WIKIMEDIA_USER_AGENT.trim();
  }
  return WIKI_USER_AGENT;
}
