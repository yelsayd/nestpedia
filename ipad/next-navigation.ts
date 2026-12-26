import { useEffect, useState } from "react";
import { currentHref, navigate, subscribe } from "./nav-bus";

const router = {
  push(href: string) {
    navigate(href, "push");
  },
  replace(href: string) {
    navigate(href, "replace");
  },
};

export function useRouter() {
  return router;
}

export function useSearchParams() {
  const [search, setSearch] = useState(() => window.location.search);
  useEffect(() => subscribe(() => setSearch(window.location.search)), []);
  useEffect(() => {
    setSearch(window.location.search);
  }, [currentHref()]);
  return new URLSearchParams(search);
}
