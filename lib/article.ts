import { parse, type HTMLElement, type Node } from "node-html-parser";

export type Part = { text: string } | { text: string; title: string };

export type CandidateImage = {
  id: string;
  file: string;
  src: string;
  caption: string;
  alt: string;
  width: number | null;
  height: number | null;
};

export type Block =
  | { type: "p"; parts: Part[] }
  | { type: "h3"; text: string }
  | { type: "ul"; items: Part[][] }
  | { type: "image"; image: CandidateImage }
  | { type: "gallery"; images: CandidateImage[] };

export type SummaryRow = {
  label: string;
  parts: Part[];
};

export type ArticleSummary = {
  title: string;
  caption: string;
  image: CandidateImage | null;
  rows: SummaryRow[];
};

export type ArticleSection = {
  id: string;
  title: string;
  blocks: Block[];
  text: string;
  summary?: ArticleSummary;
};

const SKIP_TITLES = new Set(
  [
    "references",
    "notes",
    "citations",
    "sources",
    "bibliography",
    "further reading",
    "see also",
    "related pages",
    "external links",
    "other websites",
    "footnotes",
  ].map((title) => title.toLowerCase()),
);

const DROP = new Set([
  "img",
  "table",
  "style",
  "script",
  "link",
  "meta",
  "math",
  "sup",
  "audio",
  "video",
  "nav",
]);

const SKIP_IMAGE_HOST = /\b(navbox|metadata|mw-editsection|reference|noprint|sistersitebox|vertical-navbox)\b/;
const IMAGE_FILE = /\.(apng|avif|bmp|gif|jpe?g|png|svg|webp)$/i;

export function normalizeTitle(title: string): string {
  return title.trim().replace(/ /g, "_");
}

export function canonicalTitle(title: string): string {
  const key = normalizeTitle(title);
  if (!key) return "";
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function displayTitle(title: string): string {
  return title.replace(/_/g, " ");
}

export function isMainspaceTitle(title: string): boolean {
  const key = normalizeTitle(title);
  if (!key || key.length > 180) return false;
  if (key.includes(":")) return false;
  if (key.startsWith("#")) return false;
  return true;
}

function wikiTitle(href: string): string | null {
  if (!href) return null;
  let path = href;
  try {
    if (href.startsWith("http://") || href.startsWith("https://")) {
      const url = new URL(href);
      if (!url.hostname.endsWith("wikipedia.org")) return null;
      path = url.pathname;
    }
  } catch {
    return null;
  }
  const match = path.match(/^(?:\.\/|\/wiki\/)([^?#]+)/);
  if (!match) return null;
  let title = decodeURIComponent(match[1]).replace(/ /g, "_");
  if (!isMainspaceTitle(title)) return null;
  return title;
}

function collectParts(node: Node, parts: Part[]): void {
  if (node.nodeType === 3) {
    const text = node.text.replace(/\s+/g, " ");
    if (text) parts.push({ text });
    return;
  }
  if (!(node instanceof Object) || !("tagName" in node)) return;
  const element = node as HTMLElement;
  const tag = element.tagName?.toLowerCase() ?? "";
  if (DROP.has(tag)) return;
  const classes = element.getAttribute("class") ?? "";
  if (/\b(navbox|infobox|metadata|mw-editsection|reference|noprint|hatnote)\b/.test(classes)) return;
  if (isErrorMarkup(classes)) return;
  if (tag === "a") {
    const title = wikiTitle(element.getAttribute("href") ?? "");
    const text = plainText(element);
    if (!text) return;
    if (title) parts.push({ text, title });
    else parts.push({ text });
    return;
  }
  for (const child of element.childNodes) collectParts(child, parts);
}

function cleanParts(parts: Part[]): Part[] {
  const cleaned: Part[] = [];
  for (const part of parts) {
    const text = part.text.replace(/\s+/g, " ");
    if (!text.trim()) continue;
    const next = "title" in part ? { text, title: part.title } : { text };
    const prev = cleaned[cleaned.length - 1];
    if (prev && !("title" in prev) && !("title" in next)) prev.text += next.text;
    else cleaned.push(next);
  }
  if (cleaned[0]) cleaned[0].text = cleaned[0].text.replace(/^\s+/, "");
  const last = cleaned[cleaned.length - 1];
  if (last) last.text = last.text.replace(/\s+$/, "");
  return cleaned.filter((part) => part.text.length > 0);
}

function blocksFrom(root: HTMLElement): Block[] {
  const blocks: Block[] = [];
  const visit = (element: HTMLElement) => {
    for (const child of element.childNodes) {
      if (child.nodeType === 3) continue;
      const node = child as HTMLElement;
      const tag = node.tagName?.toLowerCase() ?? "";
      const classes = node.getAttribute("class") ?? "";
      if (/\b(navbox|metadata|mw-editsection|reference|noprint)\b/.test(classes)) continue;
      if (/\binfobox\b/.test(classes)) continue;
      if (isErrorMarkup(classes)) continue;
      if (DROP.has(tag) || tag === "h2") continue;
      if (tag === "figure") {
        const image = imageFromFigure(node);
        if (image) blocks.push({ type: "image", image });
        continue;
      }
      if ((tag === "ul" || tag === "ol" || tag === "div") && /\bgallery\b/.test(classes)) {
        const images = galleryImages(node);
        if (images.length) blocks.push({ type: "gallery", images });
        continue;
      }
      if (tag === "p") {
        const parts = cleanParts(collectFrom(node));
        if (parts.length) blocks.push({ type: "p", parts });
      } else if (tag === "h3" || tag === "h4") {
        const text = plainText(node);
        if (text) blocks.push({ type: "h3", text });
      } else if (tag === "ul" || tag === "ol") {
        const items = node.childNodes
          .map((item) => item as HTMLElement)
          .filter((item) => item.tagName?.toLowerCase() === "li")
          .map((item) => cleanParts(collectFrom(item)))
          .filter((parts) => parts.length > 0);
        if (items.length) blocks.push({ type: "ul", items });
      } else if (tag === "section" || tag === "div" || tag === "blockquote") {
        visit(node);
      }
    }
  };
  visit(root);
  return blocks;
}

function collectFrom(element: HTMLElement): Part[] {
  const parts: Part[] = [];
  for (const child of element.childNodes) collectParts(child, parts);
  return parts;
}

function sectionText(title: string, blocks: Block[]): string {
  const lines = [title];
  for (const block of blocks) {
    if (block.type === "p" || block.type === "h3") {
      const text = block.type === "h3" ? block.text : block.parts.map((part) => part.text).join("");
      if (text.trim()) lines.push(text.trim());
    } else if (block.type === "ul") {
      for (const item of block.items) lines.push(item.map((part) => part.text).join("").trim());
    }
  }
  return lines.filter(Boolean).join("\n");
}

export function splitArticle(html: string, articleTitle: string): ArticleSection[] {
  const root = parse(html);
  dropNonArticleNodes(root);
  const content = root.querySelector(".mw-parser-output") ?? root.querySelector("body") ?? root;
  const sections = content.childNodes
    .map((node) => node as HTMLElement)
    .filter((node) => node.tagName?.toLowerCase() === "section");
  const result: ArticleSection[] = [];
  for (const section of sections) {
    const sectionId = section.getAttribute("data-mw-section-id") ?? String(result.length);
    const heading = section.querySelector("h2");
    const title = heading ? plainText(heading) : displayTitle(articleTitle);
    if (heading && SKIP_TITLES.has(title.toLowerCase())) continue;
    const blocks = blocksFrom(section);
    if (blocks.length === 0 && heading) continue;
    const id = sectionId === "0" ? "core" : `section-${sectionId}`;
    const numbered = blocks.map((block, index) => {
      if (block.type === "image") return { ...block, image: { ...block.image, id: `image-${id}-${index}` } };
      if (block.type === "gallery") {
        return {
          ...block,
          images: block.images.map((image, imageIndex) => ({
            ...image,
            id: `image-${id}-${index}-${imageIndex}`,
          })),
        };
      }
      return block;
    });
    result.push({ id, title, blocks: numbered, text: sectionText(title, numbered) });
  }
  if (!result.some((section) => section.id === "core")) {
    result.unshift({
      id: "core",
      title: displayTitle(articleTitle),
      blocks: [],
      text: displayTitle(articleTitle),
    });
  }
  const core = result.find((section) => section.id === "core");
  const summary = extractSummary(content, articleTitle);
  if (core && summary) {
    core.summary = summary;
    core.text = [core.text, summaryText(summary)].filter(Boolean).join("\n");
  }
  return result;
}

export function sectionImages(sections: ArticleSection[]): CandidateImage[] {
  const images: CandidateImage[] = [];
  for (const section of sections) {
    if (section.summary?.image) images.push(section.summary.image);
    for (const block of section.blocks) {
      if (block.type === "image") images.push(block.image);
      if (block.type === "gallery") images.push(...block.images);
    }
  }
  return images;
}

export function imageCheckText(image: CandidateImage): string {
  const lines: string[] = [];
  if (image.caption) lines.push(`Caption: ${image.caption}`);
  if (image.alt) lines.push(`Alt text: ${image.alt}`);
  return lines.join("\n");
}

function imageFromFigure(figure: HTMLElement): CandidateImage | null {
  if (insideSkippedImage(figure)) return null;
  const img = figure.querySelector("img");
  if (!img) return null;
  const caption = plainText(figure.querySelector("figcaption"));
  return candidateFrom(img, caption);
}

function galleryImages(root: HTMLElement): CandidateImage[] {
  if (insideSkippedImage(root)) return [];
  const boxes = root.querySelectorAll(".gallerybox");
  const items = boxes.length ? boxes : root.querySelectorAll("li");
  const images: CandidateImage[] = [];
  for (const item of items) {
    if (insideSkippedImage(item)) continue;
    const img = item.querySelector("img");
    if (!img) continue;
    const caption = plainText(item.querySelector(".gallerytext") ?? item.querySelector("figcaption"));
    const image = candidateFrom(img, caption);
    if (image) images.push(image);
  }
  return images;
}

function extractSummary(root: HTMLElement, articleTitle: string): ArticleSummary | null {
  const table = root.querySelector("table.infobox");
  if (!table) return null;
  const rows = table.querySelectorAll("tr");
  let title = displayTitle(articleTitle);
  let caption = "";
  let image: CandidateImage | null = null;
  const summaryRows: SummaryRow[] = [];
  let inClassification = false;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const cells = row.childNodes
      .map((node) => node as HTMLElement)
      .filter((node) => {
        const tag = node.tagName?.toLowerCase() ?? "";
        return tag === "td" || tag === "th";
      });
    const text = plainText(row);
    if (!text && !row.querySelector("img")) continue;
    if (index === 0 && text) title = text;
    const img = row.querySelector("img");
    if (img && !image) {
      const captionNode = row.querySelector(".infobox-caption") ?? row.querySelector("figcaption");
      if (captionNode) {
        caption = plainText(captionNode);
      } else {
        const next = rows[index + 1];
        const nextCells = next
          ? next.childNodes
              .map((node) => node as HTMLElement)
              .filter((node) => {
                const tag = node.tagName?.toLowerCase() ?? "";
                return tag === "td" || tag === "th";
              })
          : [];
        caption = next && nextCells.length === 1 && !next.querySelector("th") ? plainText(next) : "";
      }
      image = candidateFrom(img, caption);
      if (image) image = { ...image, id: "image-summary" };
      continue;
    }
    if (caption && text === caption) continue;
    if (/classification/i.test(text) && cells.length <= 1) {
      inClassification = true;
      continue;
    }
    if (!inClassification) continue;
    if (cells.length >= 2) {
      const label = plainText(cells[0]).replace(/:$/, "");
      const parts = cleanParts(collectFrom(cells[1]));
      if (label && parts.length) summaryRows.push({ label, parts });
    } else {
      const names = listItemNames(row);
      const label = names || text;
      if (label) summaryRows.push({ label, parts: [] });
    }
  }
  if (!summaryRows.length && !image) return null;
  return { title, caption: image ? caption : "", image, rows: summaryRows };
}

function summaryText(summary: ArticleSummary): string {
  const lines = [summary.title];
  if (summary.caption) lines.push(summary.caption);
  for (const row of summary.rows) {
    const value = row.parts.map((part) => part.text).join("").trim();
    lines.push(value ? `${row.label}: ${value}` : row.label);
  }
  return lines.join("\n");
}

function candidateFrom(img: HTMLElement, caption: string): CandidateImage | null {
  const file = fileTitle(img.getAttribute("resource") || img.closest("a")?.getAttribute("href") || "");
  const src = wikimediaSrc(img.getAttribute("src") || "");
  const alt = (img.getAttribute("alt") || "").replace(/\s+/g, " ").trim();
  const kind = (img.getAttribute("data-file-type") || "").toLowerCase();
  if (!file || !src || !IMAGE_FILE.test(file)) return null;
  if (kind && kind !== "bitmap" && kind !== "drawing") return null;
  if (!caption && !alt) return null;
  return {
    id: "",
    file,
    src,
    caption,
    alt,
    width: positiveInt(img.getAttribute("width")),
    height: positiveInt(img.getAttribute("height")),
  };
}

function fileTitle(value: string): string | null {
  const decoded = decodeURIComponent(value.replace(/^\.\//, "")).replace(/ /g, "_");
  if (!/^File:/i.test(decoded) || decoded.includes(":.") || decoded.length > 240) return null;
  return `File:${decoded.slice(5)}`;
}

function wikimediaSrc(value: string): string | null {
  const raw = value.startsWith("//") ? `https:${value}` : value;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    if (url.hostname !== "upload.wikimedia.org" && url.hostname !== "thumb.wikimedia.org") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function plainText(node: HTMLElement | null): string {
  if (!node) return "";
  return cleanParts(collectFrom(node))
    .map((part) => part.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function isErrorMarkup(classes: string): boolean {
  return /\b(error|scribunto-error)\b/.test(classes) || /\bmw-scribunto-error/.test(classes);
}

function dropNonArticleNodes(root: HTMLElement): void {
  for (const node of [...root.querySelectorAll("style, script, link, meta")]) node.remove();
  for (const node of [...root.querySelectorAll("[class]")]) {
    if (isErrorMarkup(node.getAttribute("class") ?? "")) node.remove();
  }
}

function listItemNames(row: HTMLElement): string {
  const items = row
    .querySelectorAll("li")
    .filter((item) => !item.querySelector("li"))
    .map((item) => plainText(item))
    .filter(Boolean);
  return items.join(" ");
}

function positiveInt(value: string | undefined): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function insideSkippedImage(node: HTMLElement): boolean {
  let current: HTMLElement | null = node;
  while (current) {
    const classes = current.getAttribute("class") ?? "";
    if (SKIP_IMAGE_HOST.test(classes)) return true;
    current = current.parentNode instanceof Object && "tagName" in current.parentNode ? (current.parentNode as HTMLElement) : null;
  }
  return false;
}
