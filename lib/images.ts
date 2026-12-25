import type { CandidateImage } from "./article";
import type { Wiki } from "./wikipedia";

export type ShownImage = CandidateImage & {
  credit: string;
  license: string;
  licenseUrl: string;
  fileUrl: string;
};

type Meta = Record<string, { value?: string } | undefined>;

const NONFREE = /fair use|non-free|nonfree|all rights reserved/i;

function userAgent(): string {
  return (
    process.env.WIKIMEDIA_USER_AGENT?.trim() ||
    "NestpediaReader/0.1 (local family reader; contact yelsayed@pm.me)"
  );
}

function plain(value: string | undefined): string {
  return (value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function httpsUrl(value: string): string {
  if (!value) return "";
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function licenseFromMetadata(
  file: string,
  wiki: Wiki,
  src: string,
  mime: string | undefined,
  meta: Meta,
): Omit<ShownImage, keyof CandidateImage> | null {
  if (mime && !mime.startsWith("image/")) return null;
  const license = plain(meta.LicenseShortName?.value);
  const usage = plain(meta.UsageTerms?.value);
  if (!license || NONFREE.test(license) || NONFREE.test(usage)) return null;
  const artist = plain(meta.Artist?.value);
  const credit = plain(meta.Credit?.value);
  const attributionRequired = plain(meta.AttributionRequired?.value).toLowerCase() === "true";
  if (attributionRequired && !artist && !credit) return null;
  const host = src.includes("/wikipedia/commons/")
    ? "commons.wikimedia.org"
    : wiki === "simple"
      ? "simple.wikipedia.org"
      : "en.wikipedia.org";
  const byline = (artist || credit).replace(/[.\s]+$/, "");
  return {
    credit: byline,
    license,
    licenseUrl: httpsUrl(plain(meta.LicenseUrl?.value)),
    fileUrl: `https://${host}/wiki/${encodeURIComponent(file).replace(/%3A/i, ":")}`,
  };
}

export async function showableImages(images: CandidateImage[], wiki: Wiki): Promise<Map<string, ShownImage>> {
  const shown = new Map<string, ShownImage>();
  const files = [...new Set(images.map((image) => image.file))];
  const records = await loadLicenses(wiki, files);
  for (const image of images) {
    const record = records.get(image.file.toLowerCase());
    if (!record) continue;
    const license = licenseFromMetadata(image.file, wiki, image.src, record.mime, record.meta);
    if (!license) continue;
    shown.set(image.id, { ...image, ...license });
  }
  return shown;
}

async function loadLicenses(
  wiki: Wiki,
  files: string[],
): Promise<Map<string, { mime?: string; meta: Meta }>> {
  const found = new Map<string, { mime?: string; meta: Meta }>();
  for (let index = 0; index < files.length; index += 20) {
    const batch = files.slice(index, index + 20);
    const host = wiki === "simple" ? "simple.wikipedia.org" : "en.wikipedia.org";
    const pages = await queryImages(host, batch);
    for (const page of pages) {
      if (!page.title) continue;
      const info = page.imageinfo?.[0];
      if (!info) continue;
      found.set(page.title.replace(/ /g, "_").toLowerCase(), {
        mime: info.mime,
        meta: info.extmetadata ?? {},
      });
    }
  }
  return found;
}

async function queryImages(
  host: string,
  files: string[],
): Promise<Array<{ title?: string; imageinfo?: Array<{ mime?: string; extmetadata?: Meta }> }>> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    prop: "imageinfo",
    titles: files.join("|"),
    iiprop: "mime|extmetadata",
    iiextmetadatafilter:
      "LicenseShortName|LicenseUrl|Artist|Credit|AttributionRequired|UsageTerms|Copyrighted",
  });
  const response = await fetch(`https://${host}/w/api.php?${params}`, {
    headers: { "User-Agent": userAgent(), Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return [];
  const body = (await response.json()) as {
    query?: { pages?: Record<string, { title?: string; imageinfo?: Array<{ mime?: string; extmetadata?: Meta }> }> };
  };
  return Object.values(body.query?.pages ?? {});
}
