"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { AppHeader } from "../AppHeader";
import { Suspense, useEffect, useRef, useState } from "react";

type Part = { text: string; title?: string };
type Block =
  | { type: "p"; parts: Part[] }
  | { type: "h3"; text: string }
  | { type: "ul"; items: Part[][] };
type Section = { id: string; title: string; blocks: Block[] };
type Article = { title: string; wiki: string; revisionId: number; sections: Section[] };

function Parts({ parts, onOpen }: { parts: Part[]; onOpen: (title: string) => void }) {
  return (
    <>
      {parts.map((part, index) =>
        part.title ? (
          <button key={index} type="button" className="linkish" onClick={() => onOpen(part.title!)}>
            {part.text}
          </button>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

function Reader() {
  const router = useRouter();
  const params = useSearchParams();
  const title = params.get("title") ?? "";
  const [article, setArticle] = useState<Article | null>(null);
  const [notice, setNotice] = useState("");
  const started = useRef<number>(Date.now());
  const articleRef = useRef<Article | null>(null);

  useEffect(() => {
    let cancelled = false;
    setArticle(null);
    started.current = Date.now();
    fetch("/api/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    })
      .then((response) => response.json())
      .then((body: Article & { status?: string }) => {
        if (cancelled) return;
        if (body.status === "ready" && body.sections) {
          const next = {
            title: body.title,
            wiki: body.wiki,
            revisionId: body.revisionId,
            sections: body.sections,
          };
          articleRef.current = next;
          setArticle(next);
          return;
        }
        if (body.status === "needs_key") {
          setNotice("This article cannot open until a parent saves the Gemini key.");
          return;
        }
        if (body.status === "needs_rules") {
          setNotice("This article cannot open until a parent turns on at least one rule.");
          return;
        }
        sessionStorage.setItem("nestpedia_notice", "That article did not open.");
        router.replace("/");
      })
      .catch(() => {
        if (!cancelled) {
          sessionStorage.setItem("nestpedia_notice", "That article did not open.");
          router.replace("/");
        }
      });
    return () => {
      cancelled = true;
      const current = articleRef.current;
      if (!current) return;
      const seconds = Math.round((Date.now() - started.current) / 1000);
      if (seconds > 0) {
        navigator.sendBeacon(
          "/api/reading",
          new Blob([JSON.stringify({ wiki: current.wiki, title: current.title, seconds })], {
            type: "application/json",
          }),
        );
      }
    };
  }, [title, router]);

  function openTitle(next: string) {
    router.push(`/read?title=${encodeURIComponent(next)}`);
  }

  if (!article) {
    return (
      <>
        <AppHeader mode="reader" />
        <main className="shell">
          {notice ? (
            <div className="panel">
              <p className="note">{notice}</p>
              <div className="actions">
                <button type="button" className="primary" onClick={() => router.push("/")}>
                  Back to search
                </button>
              </div>
            </div>
          ) : (
            <div className="spinner-wrap">
              <div className="spinner" aria-label="Loading" />
            </div>
          )}
        </main>
      </>
    );
  }

  return (
    <>
      <AppHeader mode="reader" />
      <main className="shell article">
      <div className="top">
        <button type="button" className="quiet" onClick={() => router.push("/")}>
          Back
        </button>
      </div>
      <h1>{article.title}</h1>
      {article.sections.map((section) => (
        <section key={section.id}>
          {section.id === "core" ? null : <h2>{section.title}</h2>}
          {section.blocks.map((block, index) => {
            if (block.type === "h3") return <h3 key={index}>{block.text}</h3>;
            if (block.type === "ul") {
              return (
                <ul key={index}>
                  {block.items.map((item, itemIndex) => (
                    <li key={itemIndex}>
                      <Parts parts={item} onOpen={openTitle} />
                    </li>
                  ))}
                </ul>
              );
            }
            return (
              <p key={index}>
                <Parts parts={block.parts} onOpen={openTitle} />
              </p>
            );
          })}
        </section>
      ))}
      <p className="source">Text from Wikipedia.</p>
      </main>
    </>
  );
}

export default function ReadPage() {
  return (
    <Suspense
      fallback={
        <main className="shell">
          <div className="spinner-wrap">
            <div className="spinner" aria-label="Loading" />
          </div>
        </main>
      }
    >
      <Reader />
    </Suspense>
  );
}
