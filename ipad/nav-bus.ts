type Listener = () => void;

const listeners = new Set<Listener>();

export function currentHref(): string {
  return window.location.pathname + window.location.search;
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  for (const listener of listeners) listener();
}

export function navigate(href: string, mode: "push" | "replace" = "push"): void {
  if (mode === "replace") window.history.replaceState({}, "", href);
  else window.history.pushState({}, "", href);
  emit();
}

export function startNavBus(): void {
  window.addEventListener("popstate", emit);
}
