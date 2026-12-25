import { cookies } from "next/headers";
import { PARENT_COOKIE, sessionValid } from "./settings";

export async function parentUnlocked(): Promise<boolean> {
  const jar = await cookies();
  return sessionValid(jar.get(PARENT_COOKIE)?.value);
}

export function parentCookie(token: string) {
  return {
    name: PARENT_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 12,
  };
}
