"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { AppHeader } from "../AppHeader";
import { Breadcrumbs } from "../Breadcrumbs";
import {
  dropCurrent,
  hereHref,
  previousHref,
  readTrail,
  recordOpened,
  resetTrail,
  truncateTo,
  type Crumb,
} from "../nav";
import { Suspense, useEffect, useRef, useState } from "react";

type Part = { text: string; title?: string };
type ShownImage = {
  src: string;
  caption: string;
  alt: string;
  width: number | null;
  height: number | null;
  credit: string;
  license: string;
  licenseUrl: string;
  fileUrl: string;
};
type Block =
  | { type: "p"; parts: Part[] }
  | { type: "h3"; text: string }
  | { type: "ul"; items: Part[][] }
  | { type: "image"; image: ShownImage }
  | { type: "gallery"; images: ShownImage[] };
type Section = { id: string; title: string; blocks: Block[] };
type Summary = {
  title: string;
  caption: string;
  image: ShownImage | null;
  rows: Array<{ label: string; parts: Part[] }>;
};
type RelatedPage = { title: string; key: string };
type Article = {
  title: string;
  wiki: string;
  revisionId: number;
  sections: Section[];
  summary: Summary | null;
  related: RelatedPage[];
};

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

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path fill="currentColor" d="M14.5 5.5 8 12l6.5 6.5 1.4-1.4L10.8 12l5.1-5.1z" />
    </svg>
  );
}

function ArticleImage({
  image,
  beside = false,
  onOpen,
}: {
  image: ShownImage;
  beside?: boolean;
  onOpen: (image: ShownImage) => void;
}) {
  return (
    <figure className={beside ? "article-image beside" : "article-image"}>
      <button type="button" className="image-open" onClick={() => onOpen(image)} aria-label="Show image fullscreen">
        <img
          src={image.src}
          alt={image.alt || image.caption}
          width={image.width ?? undefined}
          height={image.height ?? undefined}
        />
      </button>
      {image.caption ? <figcaption>{image.caption}</figcaption> : null}
      <p className="image-credit">
        {image.credit ? `${image.credit}. ` : ""}
        {image.licenseUrl ? <a href={image.licenseUrl}>{image.license}</a> : image.license}
        {". "}
        <a href={image.fileUrl}>File page</a>
      </p>
    </figure>
  );
}

function ImageLightbox({ image, onClose }: { image: ShownImage; onClose: () => void }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Fullscreen image" onClick={onClose}>
      <button type="button" className="lightbox-close" onClick={onClose} aria-label="Close fullscreen image">
        Close
      </button>
      <img src={image.src} alt={image.alt || image.caption} />
    </div>
  );
}

function leaveFailedOpen(router: { replace: (href: string) => void }) {
  const previous = previousHref();
  if (previous === "/" || previous.startsWith("/?")) {
    sessionStorage.setItem("nestpedia_notice", "That article did not open.");
  }
  router.replace(previous || "/");
}

function Reader() {
  const router = useRouter();
  const params = useSearchParams();
  const title = params.get("title") ?? "";
  const [article, setArticle] = useState<Article | null>(null);
  const [notice, setNotice] = useState("");
  const started = useRef<number>(Date.now());
  const articleRef = useRef<Article | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const [trail, setTrail] = useState<Crumb[]>([]);
  const [lightbox, setLightbox] = useState<ShownImage | null>(null);
  const closeLightbox = useRef(() => setLightbox(null)).current;

  useEffect(() => {
    setTrail(readTrail());
  }, [title]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setArticle(null);
    setNotice("");
    setLightbox(null);
    started.current = Date.now();
    if (!title) {
      return () => {
        cancelled = true;
        controller.abort();
      };
    }
    fetch("/api/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
      signal: controller.signal,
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
            summary: body.summary ?? null,
            related: body.related ?? [],
          };
          articleRef.current = next;
          setArticle(next);
          setTrail(recordOpened({ href: hereHref(), title: next.title }));
          return;
        }
        if (body.status === "needs_key") {
          setNotice("This article cannot open until a parent saves the Gemini key.");
          return;
        }
        if (body.status === "blocked") {
          setNotice("This article is not available.");
          return;
        }
        leaveFailedOpen(router);
      })
      .catch((error: unknown) => {
        if (cancelled || (error instanceof DOMException && error.name === "AbortError")) return;
        leaveFailedOpen(router);
      });
    return () => {
      cancelled = true;
      controller.abort();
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

  function goBack() {
    const trailNow = readTrail();
    if (trailNow[trailNow.length - 1]?.href === hereHref()) {
      router.push(dropCurrent());
      return;
    }
    router.push(previousHref());
  }

  function goHome() {
    resetTrail();
    router.push("/");
  }

  function openCrumb(index: number) {
    router.push(truncateTo(index));
  }

  const crumbs = (
    <Breadcrumbs crumbs={trail} onHome={goHome} onCrumb={openCrumb} />
  );

  if (!article) {
    return (
      <>
        <AppHeader mode="reader" readerSearch breadcrumbs={notice ? crumbs : undefined} />
        <main className="shell">
          {notice ? (
            <div className="panel">
              {crumbs}
              <p className="note">{notice}</p>
              <div className="actions">
                <button type="button" className="back-button" onClick={goBack}>
                  <BackIcon />
                  Back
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

  const contents = article.sections.flatMap((section) => {
    if (section.id === "core") return [];
    const items = [{ id: section.id, title: section.title, level: 2 }];
    section.blocks.forEach((block, index) => {
      if (block.type === "h3") items.push({ id: `${section.id}-h3-${index}`, title: block.text, level: 3 });
    });
    return items;
  });

  return (
    <>
      <AppHeader mode="reader" readerSearch breadcrumbs={crumbs} />
      <main className="shell article">
        <div className="top">
          <button type="button" className="back-button" onClick={goBack}>
            <BackIcon />
            Back
          </button>
        </div>
        {crumbs}
        <h1>{article.title}</h1>
        {article.summary ? (
          <aside className="summary-card">
            <h2>{article.summary.title}</h2>
            {article.summary.image ? <ArticleImage image={article.summary.image} onOpen={setLightbox} /> : null}
            {article.summary.image && article.summary.caption && !article.summary.image.caption ? (
              <p className="summary-caption">{article.summary.caption}</p>
            ) : null}
            {article.summary.rows.length ? (
              <>
                <h3>Classification</h3>
                <dl>
                  {article.summary.rows.map((row, index) => (
                    <div className="summary-row" key={`${index}:${row.label}`}>
                      <dt>{row.label}</dt>
                      <dd>
                        <Parts parts={row.parts} onOpen={openTitle} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}
          </aside>
        ) : null}
        {contents.length ? (
          <nav className="toc" aria-label="Contents">
            <h2>Contents</h2>
            <ol>
              {contents.map((item) => (
                <li key={item.id} className={item.level === 3 ? "toc-sub" : undefined}>
                  <a href={`#${encodeURIComponent(item.id)}`}>{item.title}</a>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        {article.sections.map((section) => (
          <section key={section.id} id={section.id}>
            {section.id === "core" ? null : <h2>{section.title}</h2>}
            {section.blocks.map((block, index) =>
              block.type === "image" ? (
                <ArticleImage image={block.image} beside onOpen={setLightbox} key={`image-${index}`} />
              ) : null,
            )}
            {section.blocks.map((block, index) => {
              if (block.type === "image") return null;
              if (block.type === "gallery") {
                return (
                  <div className="article-gallery" key={`gallery-${index}`}>
                    {block.images.map((image) => (
                      <ArticleImage image={image} onOpen={setLightbox} key={image.src} />
                    ))}
                  </div>
                );
              }
              if (block.type === "h3") {
                return (
                  <h3 key={index} id={`${section.id}-h3-${index}`}>
                    {block.text}
                  </h3>
                );
              }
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
        {article.related.length ? (
          <section className="related-pages" id="related-pages">
            <h2>Related pages</h2>
            <ul>
              {article.related.map((page) => (
                <li key={page.key}>
                  <button type="button" className="linkish" onClick={() => openTitle(page.key)}>
                    {page.title}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="source">Text and images from Wikipedia.</p>
      </main>
      {contents.length ? (
        <>
          <button
            type="button"
            className="toc-button"
            aria-expanded={tocOpen}
            aria-controls="article-contents"
            onClick={() => setTocOpen((open) => !open)}
          >
            Contents
          </button>
          {tocOpen ? (
            <nav className="toc-panel" id="article-contents" aria-label="Contents">
              <h2>Contents</h2>
              <ol>
                {contents.map((item) => (
                  <li key={item.id} className={item.level === 3 ? "toc-sub" : undefined}>
                    <a
                      href={`#${encodeURIComponent(item.id)}`}
                      onClick={() => setTocOpen(false)}
                    >
                      {item.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}
        </>
      ) : null}
      {lightbox ? <ImageLightbox image={lightbox} onClose={closeLightbox} /> : null}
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
