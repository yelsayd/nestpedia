const KEY = "nestpedia_stack";

function readStack(): string[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || "[]") as unknown;
    return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function writeStack(stack: string[]): void {
  sessionStorage.setItem(KEY, JSON.stringify(stack.slice(-40)));
}

export function rememberHere(): void {
  const here = window.location.pathname + window.location.search;
  const stack = readStack();
  if (stack[stack.length - 1] !== here) stack.push(here);
  writeStack(stack);
}

export function takePrevious(): string {
  const here = window.location.pathname + window.location.search;
  const stack = readStack();
  if (stack[stack.length - 1] === here) stack.pop();
  const previous = stack.pop();
  writeStack(stack);
  return previous || "/";
}
