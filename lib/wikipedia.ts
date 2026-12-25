import { canonicalTitle, displayTitle, isMainspaceTitle, normalizeTitle } from "./article";

export type Wiki = "simple" | "en";

export type SearchHit = {
  title: string;
  key: string;
  wiki: Wiki;
};

export type WikiPage = {
  wiki: Wiki;
  requestedTitle: string;
  title: string;
  key: string;
  revisionId: number;
  licenseUrl: string;
  html: string;
};

const HOSTS: Record<Wiki, string> = {
  simple: "simple.wikipedia.org",
  en: "en.wikipedia.org",
};

let active = 0;
const waiting: Array<() => void> = [];
let lastStart = 0;

function userAgent(): string {
  return (
    process.env.WIKIMEDIA_USER_AGENT?.trim() ||
    "NestpediaReader/0.1 (local family reader; contact yelsayed@pm.me)"
  );
}

async function acquire(): Promise<void> {
  if (active >= 3) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  active += 1;
  const wait = Math.max(0, 220 - (Date.now() - lastStart));
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  lastStart = Date.now();
}

function release(): void {
  active -= 1;
  waiting.shift()?.();
}

async function wikiGet(wiki: Wiki, path: string): Promise<Response> {
  await acquire();
  try {
    const url = `https://${HOSTS[wiki]}${path}`;
    let response = await fetch(url, {
      headers: {
        "User-Agent": userAgent(),
        Accept: "application/json",
        "Accept-Encoding": "gzip",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 429 || response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      response = await fetch(url, {
        headers: {
          "User-Agent": userAgent(),
          Accept: "application/json",
          "Accept-Encoding": "gzip",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
      });
    }
    return response;
  } finally {
    release();
  }
}

export async function searchTitles(query: string): Promise<SearchHit[]> {
  const q = query.trim().slice(0, 80);
  if (!q) return [];
  const encoded = encodeURIComponent(q);
  const [simple, english] = await Promise.all([
    readSearch("simple", encoded),
    readSearch("en", encoded),
  ]);
  const seen = new Set<string>();
  const hits: SearchHit[] = [];
  for (const hit of [...simple, ...english]) {
    const key = hit.key.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push(hit);
    if (hits.length >= 8) break;
  }
  return hits;
}

async function readSearch(wiki: Wiki, encoded: string): Promise<SearchHit[]> {
  const response = await wikiGet(wiki, `/w/rest.php/v1/search/title?q=${encoded}&limit=8`);
  if (!response.ok) return [];
  const body = (await response.json()) as {
    pages?: Array<{ title?: string; key?: string }>;
  };
  return (body.pages ?? [])
    .filter((page) => page.key && page.title && isMainspaceTitle(page.key))
    .map((page) => ({
      title: page.title || displayTitle(page.key || ""),
      key: normalizeTitle(page.key || ""),
      wiki,
    }));
}

export async function fetchRelatedPages(wiki: Wiki, title: string): Promise<SearchHit[]> {
  const page = displayTitle(normalizeTitle(title));
  if (!page) return [];
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `morelike:${page}`,
    gsrnamespace: "0",
    gsrlimit: "3",
    gsrqiprofile: "classic_noboostlinks",
  });
  const response = await wikiGet(wiki, `/w/api.php?${params}`);
  if (!response.ok) return [];
  const body = (await response.json()) as {
    query?: { pages?: Array<{ title?: string; index?: number; ns?: number }> };
  };
  const current = page.toLowerCase();
  return (body.query?.pages ?? [])
    .filter((item) => item.title && item.ns === 0 && isMainspaceTitle(item.title) && item.title.toLowerCase() !== current)
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .slice(0, 3)
    .map((item) => ({
      title: item.title || "",
      key: normalizeTitle(item.title || ""),
      wiki,
    }));
}

export async function fetchPage(title: string): Promise<WikiPage | null> {
  const requested = canonicalTitle(title);
  if (!isMainspaceTitle(requested)) return null;
  const simple = await fetchRevision("simple", requested);
  if (simple) return simple;
  return fetchRevision("en", requested);
}

async function fetchRevision(wiki: Wiki, title: string): Promise<WikiPage | null> {
  const first = await followPage(wiki, title);
  if (!first) return null;
  const revisionId = first.latest?.id ?? first.id;
  if (!revisionId) return null;
  const pinned = await followRevision(wiki, revisionId);
  const page = pinned ?? first;
  const html = page.html;
  const revision = page.id ?? revisionId;
  const key = normalizeTitle(page.key || page.title || title);
  if (!html || !isMainspaceTitle(key)) return null;
  return {
    wiki,
    requestedTitle: title,
    title: page.title || displayTitle(key),
    key,
    revisionId: revision,
    licenseUrl: page.license?.url || "https://creativecommons.org/licenses/by-sa/4.0/",
    html,
  };
}

type RawPage = {
  title?: string;
  key?: string;
  html?: string;
  id?: number;
  latest?: { id?: number };
  license?: { url?: string };
};

async function followPage(wiki: Wiki, title: string): Promise<RawPage | null> {
  let current = normalizeTitle(title);
  for (let hop = 0; hop < 5; hop += 1) {
    const response = await wikiGet(
      wiki,
      `/w/rest.php/v1/page/${encodeURIComponent(current)}/with_html?redirect=no`,
    );
    if (response.status === 404) return null;
    if (response.status === 307 || response.status === 301 || response.status === 302) {
      const next = redirectTitle(response.headers.get("location"), wiki);
      if (!next) return null;
      current = next;
      continue;
    }
    if (!response.ok) throw new Error(`Wikipedia returned ${response.status}`);
    return (await response.json()) as RawPage;
  }
  return null;
}

async function followRevision(wiki: Wiki, revisionId: number): Promise<RawPage | null> {
  const response = await wikiGet(wiki, `/w/rest.php/v1/revision/${revisionId}/with_html`);
  if (!response.ok) return null;
  return (await response.json()) as RawPage;
}

function redirectTitle(location: string | null, wiki: Wiki): string | null {
  if (!location) return null;
  try {
    const url = new URL(location, `https://${HOSTS[wiki]}`);
    if (url.hostname !== HOSTS[wiki]) return null;
    const match = url.pathname.match(/\/page\/([^/]+)\/with_html/);
    if (!match) return null;
    const title = decodeURIComponent(match[1]);
    return isMainspaceTitle(title) ? normalizeTitle(title) : null;
  } catch {
    return null;
  }
}
