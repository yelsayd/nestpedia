export type Crumb = { href: string; title: string };

const KEY = "nestpedia_trail";
const LIMIT = 40;

function isCrumb(value: unknown): value is Crumb {
  if (!value || typeof value !== "object") return false;
  const crumb = value as Crumb;
  return typeof crumb.href === "string" && typeof crumb.title === "string";
}

export function readTrail(): Crumb[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || "[]") as unknown;
    return Array.isArray(value) ? value.filter(isCrumb).slice(-LIMIT) : [];
  } catch {
    return [];
  }
}

function writeTrail(trail: Crumb[]): void {
  sessionStorage.setItem(KEY, JSON.stringify(trail.slice(-LIMIT)));
}

export function resetTrail(): void {
  sessionStorage.removeItem(KEY);
}

export function hereHref(): string {
  return window.location.pathname + window.location.search;
}

export function recordOpened(crumb: Crumb): Crumb[] {
  const trail = readTrail();
  const last = trail[trail.length - 1];
  if (last && last.href === crumb.href) {
    if (last.title !== crumb.title) {
      trail[trail.length - 1] = crumb;
      writeTrail(trail);
    }
    return trail;
  }
  trail.push(crumb);
  writeTrail(trail);
  return trail;
}

export function dropCurrent(): string {
  const trail = readTrail();
  trail.pop();
  writeTrail(trail);
  return trail[trail.length - 1]?.href || "/";
}

export function previousHref(): string {
  return readTrail().at(-1)?.href || "/";
}

export function truncateTo(index: number): string {
  const trail = readTrail().slice(0, index + 1);
  writeTrail(trail);
  return trail[trail.length - 1]?.href || "/";
}
