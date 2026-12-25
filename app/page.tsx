"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Hit = { title: string; key: string };

export default function HomePage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setHits([]);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setSearching(true);
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((body: { titles?: Hit[] }) => {
          setHits(body.titles ?? []);
          setSearching(false);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          setHits([]);
          setSearching(false);
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <main className="shell">
      <div className="top">
        <h1 className="brand">Nestpedia</h1>
        <Link className="quiet" href="/parent">
          Parent
        </Link>
      </div>
      <label>
        <span className="quiet">Search</span>
        <input
          className="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          autoFocus
        />
      </label>
      {searching ? (
        <div className="spinner-wrap" style={{ minHeight: 120 }}>
          <div className="spinner" aria-label="Loading" />
        </div>
      ) : (
        <ul className="results">
          {hits.map((hit) => (
            <li key={hit.key}>
              <button type="button" onClick={() => router.push(`/read?title=${encodeURIComponent(hit.key)}`)}>
                {hit.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
