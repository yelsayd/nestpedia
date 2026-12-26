import {
  canonicalTitle,
  displayTitle,
  imageCheckText,
  sectionImages,
  splitArticle,
  type ArticleSection,
  type ArticleSummary,
  type Block,
  type Part,
} from "../lib/article";
import { showableImages, type ShownImage } from "../lib/images";
import {
  CACHE_MS,
  decideArticle,
  rulesAreActive,
  rulesKey,
  validJudgment,
  type Judgment,
  type Rules,
} from "../lib/rules";
import { fetchPage, fetchRelatedPages, type WikiPage } from "../lib/wikipedia";
import { geminiConfigured, judgeArticle } from "./gemini";
import { loadRules } from "./settings";
import { sql } from "./sql";

export type DisplayBlock =
  | Exclude<Block, { type: "image" } | { type: "gallery" }>
  | { type: "image"; image: ShownImage }
  | { type: "gallery"; images: ShownImage[] };

export type DisplaySection = {
  id: string;
  title: string;
  blocks: DisplayBlock[];
};

export type DisplaySummary = {
  title: string;
  caption: string;
  image: ShownImage | null;
  rows: Array<{ label: string; parts: Part[] }>;
};

export type RelatedPage = {
  title: string;
  key: string;
};

type DisplayArticle = {
  sections: DisplaySection[];
  summary: DisplaySummary | null;
  related: RelatedPage[];
};

export type OpenResult =
  | {
      status: "ready";
      title: string;
      wiki: string;
      revisionId: number;
      sections: DisplaySection[];
      summary: DisplaySummary | null;
      related: RelatedPage[];
    }
  | { status: "unavailable" }
  | { status: "blocked" }
  | { status: "needs_key" };

type CacheRow = {
  wiki: string;
  resolved_title: string;
  revision_id: string | number;
  blocked: number | boolean;
  display_json: DisplayArticle | DisplaySection[] | string;
  checked_at: string;
};

function parseDisplay(value: CacheRow["display_json"]): DisplayArticle {
  const parsed = typeof value === "string" ? (JSON.parse(value) as DisplayArticle | DisplaySection[]) : value;
  if (Array.isArray(parsed)) return { sections: parsed, summary: null, related: [] };
  return { sections: parsed.sections ?? [], summary: parsed.summary ?? null, related: parsed.related ?? [] };
}

function isBlocked(value: number | boolean): boolean {
  return value === true || value === 1;
}

export async function blockedTitles(titles: string[], rules: Rules): Promise<Set<string>> {
  if (titles.length === 0) return new Set();
  const key = rulesKey(rules);
  const cutoff = new Date(Date.now() - CACHE_MS).toISOString();
  const rows = await sql<{ requested_title: string; resolved_title: string }>(
    "select requested_title, resolved_title from checked_articles where rules_key = $1 and blocked = 1 and checked_at > $2",
    [key, cutoff],
  );
  const blocked = new Set<string>();
  for (const row of rows) {
    blocked.add(row.requested_title.toLowerCase());
    blocked.add(row.resolved_title.toLowerCase());
    blocked.add(displayTitle(row.requested_title).toLowerCase());
    blocked.add(displayTitle(row.resolved_title).toLowerCase());
  }
  return new Set(titles.filter((title) => blocked.has(title.toLowerCase())));
}

export async function openArticle(title: string): Promise<OpenResult> {
  const rules = await loadRules();
  const requested = canonicalTitle(title);
  const cached = await sql<CacheRow>(
    `select wiki, resolved_title, revision_id, blocked, display_json, checked_at
     from checked_articles
     where rules_key = $1 and requested_title = $2
     order by checked_at desc
     limit 1`,
    [rulesKey(rules), requested],
  );
  const hit = cached[0];
  if (hit && Date.now() - new Date(hit.checked_at).getTime() < CACHE_MS) {
    if (isBlocked(hit.blocked)) return { status: "blocked" };
    const display = parseDisplay(hit.display_json);
    const related = await visibleRelated(display.related, rules);
    await recordDisplay(hit.resolved_title, hit.wiki, Number(hit.revision_id));
    return {
      status: "ready",
      title: displayTitle(hit.resolved_title),
      wiki: hit.wiki,
      revisionId: Number(hit.revision_id),
      sections: display.sections,
      summary: display.summary,
      related,
    };
  }

  const checkRequired = rulesAreActive(rules);
  if (checkRequired && !(await geminiConfigured())) return { status: "needs_key" };

  const page = await fetchPage(requested);
  if (!page) return { status: "unavailable" };

  const sections = splitArticle(page.html, page.key);
  if (!checkRequired) {
    const display = await displayArticle(sections, page.wiki, page.key, rules);
    await storeChecked(rules, page, false, display, { mode: "unchecked" });
    await recordDisplay(page.key, page.wiki, page.revisionId);
    return {
      status: "ready",
      title: page.title,
      wiki: page.wiki,
      revisionId: page.revisionId,
      sections: display.sections,
      summary: display.summary,
      related: display.related,
    };
  }

  const core = sections.find((section) => section.id === "core");
  const coreImages = core ? sectionImages([core]) : [];
  const coreText = [core?.text || page.title, ...coreImages.map((image) => imageCheckText(image))]
    .filter(Boolean)
    .join("\n");
  let judgment: Judgment;
  try {
    judgment = await judgeArticle({
      rules,
      title: page.title,
      wiki: page.wiki,
      revisionId: page.revisionId,
      coreText,
    });
  } catch {
    return { status: "unavailable" };
  }
  if (!validJudgment(judgment, page.revisionId, rules.version)) {
    return { status: "unavailable" };
  }

  const decision = decideArticle(judgment);
  const display = decision.blocked
    ? { sections: [], summary: null, related: [] }
    : await displayArticle(sections, page.wiki, page.key, rules);

  await storeChecked(rules, page, decision.blocked, display, judgment);

  if (decision.blocked) {
    await sql(
      "insert into block_log (title, wiki, revision_id, rules_version, reason, created_at) values ($1, $2, $3, $4, $5, $6)",
      [page.title, page.wiki, page.revisionId, rules.version, decision.reason.slice(0, 500), new Date().toISOString()],
    );
    return { status: "blocked" };
  }

  await recordDisplay(page.key, page.wiki, page.revisionId);
  return {
    status: "ready",
    title: page.title,
    wiki: page.wiki,
    revisionId: page.revisionId,
    sections: display.sections,
    summary: display.summary,
    related: display.related,
  };
}

async function displayArticle(
  sections: ArticleSection[],
  wiki: WikiPage["wiki"],
  title: string,
  rules: Rules,
): Promise<DisplayArticle> {
  const licensed = await showableImages(sectionImages(sections), wiki);
  const core = sections.find((section) => section.id === "core");
  return {
    sections: sections.map((section) => ({
      id: section.id,
      title: section.title,
      blocks: section.blocks.flatMap((block): DisplayBlock[] => {
        if (block.type === "image") {
          const image = licensed.get(block.image.id);
          return image ? [{ type: "image", image }] : [];
        }
        if (block.type === "gallery") {
          const images = block.images.flatMap((image) => {
            const shown = licensed.get(image.id);
            return shown ? [shown] : [];
          });
          return images.length ? [{ type: "gallery", images }] : [];
        }
        return [block];
      }),
    })),
    summary: displaySummary(core?.summary, licensed),
    related: await visibleRelated(await relatedFor(wiki, title), rules),
  };
}

async function relatedFor(wiki: WikiPage["wiki"], title: string): Promise<RelatedPage[]> {
  try {
    const pages = await fetchRelatedPages(wiki, title);
    return pages.map((page) => ({ title: page.title, key: page.key }));
  } catch {
    return [];
  }
}

async function visibleRelated(pages: RelatedPage[], rules: Rules): Promise<RelatedPage[]> {
  const blocked = await blockedTitles(
    pages.flatMap((page) => [page.title, page.key]),
    rules,
  );
  return pages.filter((page) => !blocked.has(page.title) && !blocked.has(page.key));
}

function displaySummary(summary: ArticleSummary | undefined, licensed: Map<string, ShownImage>): DisplaySummary | null {
  if (!summary) return null;
  const image = summary.image ? licensed.get(summary.image.id) ?? null : null;
  return {
    title: summary.title,
    caption: image ? summary.caption : "",
    image,
    rows: summary.rows,
  };
}

async function storeChecked(
  rules: Rules,
  page: WikiPage,
  blocked: boolean,
  display: DisplayArticle,
  judgment: unknown,
): Promise<void> {
  await sql(
    `insert into checked_articles
      (rules_key, wiki, requested_title, resolved_title, revision_id, license_url, blocked, display_json, judgment_json, checked_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     on conflict (rules_key, wiki, requested_title) do update set
       resolved_title = excluded.resolved_title,
       revision_id = excluded.revision_id,
       license_url = excluded.license_url,
       blocked = excluded.blocked,
       display_json = excluded.display_json,
       judgment_json = excluded.judgment_json,
       checked_at = excluded.checked_at`,
    [
      rulesKey(rules),
      page.wiki,
      page.requestedTitle,
      page.key,
      page.revisionId,
      page.licenseUrl,
      blocked ? 1 : 0,
      JSON.stringify(display),
      JSON.stringify(judgment),
      new Date().toISOString(),
    ],
  );
}

function revisionUrl(wiki: string, title: string, revisionId: number): string {
  const host = wiki === "simple" ? "simple.wikipedia.org" : "en.wikipedia.org";
  const page = encodeURIComponent(title.trim().replace(/ /g, "_"));
  return `https://${host}/w/index.php?title=${page}&oldid=${revisionId}`;
}

async function recordDisplay(title: string, wiki: string, revisionId: number): Promise<void> {
  await sql(
    "insert into display_log (title, wiki, revision_id, article_url, opened_at) values ($1, $2, $3, $4, $5)",
    [displayTitle(title), wiki, revisionId, revisionUrl(wiki, title, revisionId), new Date().toISOString()],
  );
}

export async function recordSearch(query: string, titles: string[]): Promise<void> {
  await sql("insert into search_log (query, titles, created_at) values ($1, $2, $3)", [
    query.slice(0, 120),
    JSON.stringify(titles),
    new Date().toISOString(),
  ]);
}

export async function addReadingTime(wiki: string, title: string, seconds: number): Promise<void> {
  const add = Math.max(0, Math.min(120, Math.floor(seconds)));
  if (!add || !title) return;
  await sql(
    `insert into reading_time (wiki, title, seconds, updated_at)
     values ($1, $2, $3, $4)
     on conflict (wiki, title) do update set
       seconds = reading_time.seconds + excluded.seconds,
       updated_at = excluded.updated_at`,
    [wiki.slice(0, 16), title.slice(0, 180), add, new Date().toISOString()],
  );
}
