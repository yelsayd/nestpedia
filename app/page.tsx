"use client";

import { useRouter } from "next/navigation";
import { AppHeader } from "./AppHeader";
import { resetTrail } from "./nav";
import { useEffect, useRef, useState } from "react";

type Hit = { title: string; key: string };

export default function HomePage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const restored = useRef(false);

  useEffect(() => {
    const saved = sessionStorage.getItem("nestpedia_query") ?? "";
    const savedNotice = sessionStorage.getItem("nestpedia_notice") ?? "";
    if (saved) setQuery(saved);
    if (savedNotice) {
      setNotice(savedNotice);
      sessionStorage.removeItem("nestpedia_notice");
    }
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    sessionStorage.setItem("nestpedia_query", query);
  }, [query]);

  useEffect(() => {
    function clearSearch() {
      setQuery("");
      setHits([]);
      setNotice("");
      setSearching(false);
      sessionStorage.removeItem("nestpedia_query");
    }
    window.addEventListener("nestpedia-clear-search", clearSearch);
    return () => window.removeEventListener("nestpedia-clear-search", clearSearch);
  }, []);

  useEffect(() => {
    setActive(0);
  }, [hits]);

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
    <>
      <AppHeader mode="reader" />
      <main className="shell">
      <label className="home-search">
        <span className="quiet">Search</span>
        <input
          className="search"
          value={query}
          onChange={(event) => {
            setNotice("");
            setQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && hits.length) {
              event.preventDefault();
              setActive((current) => (current + 1) % hits.length);
            } else if (event.key === "ArrowUp" && hits.length) {
              event.preventDefault();
              setActive((current) => (current - 1 + hits.length) % hits.length);
            } else if (event.key === "Enter" && hits[active]) {
              event.preventDefault();
              resetTrail();
              router.push(`/read?title=${encodeURIComponent(hits[active].key)}`);
            }
          }}
          autoComplete="off"
          autoFocus
        />
      </label>
      {notice ? <p className="note">{notice}</p> : null}
      {searching ? (
        <div className="spinner-wrap" style={{ minHeight: 120 }}>
          <div className="spinner" aria-label="Loading" />
        </div>
      ) : (
        <ul className="results">
          {hits.map((hit, index) => (
            <li key={hit.key}>
              <button
                type="button"
                className={index === active ? "active" : undefined}
                aria-current={index === active ? "true" : undefined}
                onMouseEnter={() => setActive(index)}
                onClick={() => {
                  resetTrail();
                  router.push(`/read?title=${encodeURIComponent(hit.key)}`);
                }}
              >
                {hit.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      </main>
    </>
  );
}
