"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Crumb } from "./nav";

function HomeIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M10 3.5 2.92 9.33l1.08 1.25L5 9.75v6.92h4.17v-4.17h1.66v4.17H15v-6.92l1 .83 1.08-1.25z"
      />
    </svg>
  );
}

export function Breadcrumbs({
  crumbs,
  onHome,
  onCrumb,
}: {
  crumbs: Crumb[];
  onHome: () => void;
  onCrumb: (index: number) => void;
}) {
  const navRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [start, setStart] = useState(0);

  useLayoutEffect(() => {
    const nav = navRef.current;
    const measure = measureRef.current;
    if (!nav || !measure) return;

    function layout() {
      if (!nav || !measure) return;
      const available = nav.clientWidth;
      const home = measure.querySelector<HTMLElement>("[data-home]");
      const ellipsis = measure.querySelector<HTMLElement>("[data-ellipsis]");
      const articles = [...measure.querySelectorAll<HTMLElement>("[data-article]")];
      if (!home || !ellipsis) return;

      const widths = articles.map((item) => item.getBoundingClientRect().width);
      const full = home.getBoundingClientRect().width + widths.reduce((sum, width) => sum + width, 0);
      if (full <= available + 0.5) {
        setStart(0);
        return;
      }

      const collapsedBase = home.getBoundingClientRect().width + ellipsis.getBoundingClientRect().width;
      let used = collapsedBase;
      let nextStart = Math.max(articles.length - 1, 0);
      for (let index = articles.length - 1; index >= 0; index -= 1) {
        const width = widths[index] ?? 0;
        if (used + width > available + 0.5 && index < articles.length - 1) break;
        used += width;
        nextStart = index;
      }
      setStart(nextStart);
    }

    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [crumbs]);

  const collapsed = start > 0;
  const visible = crumbs.slice(start);

  return (
    <nav ref={navRef} className="breadcrumbs" aria-label="Reading path">
      <div ref={measureRef} className="breadcrumbs-measure" aria-hidden="true">
        <span data-home className="crumb crumb-home">
          <HomeIcon />
        </span>
        <span data-ellipsis className="crumb crumb-ellipsis">
          <span className="crumb-sep">/</span>…
        </span>
        {crumbs.map((crumb, index) => (
          <span key={`measure:${index}:${crumb.href}`} data-article className="crumb">
            <span className="crumb-sep">/</span>
            {crumb.title}
          </span>
        ))}
      </div>
      <ol>
        <li>
          <button type="button" className="crumb-link crumb-home" aria-label="Home" onClick={onHome}>
            <HomeIcon />
          </button>
        </li>
        {collapsed ? (
          <li className="crumb-ellipsis" aria-hidden="true">
            <span className="crumb-sep">/</span>…
          </li>
        ) : null}
        {visible.map((crumb, offset) => {
          const index = start + offset;
          const current = index === crumbs.length - 1;
          return (
            <li key={`${index}:${crumb.href}`}>
              <span className="crumb-sep">/</span>
              {current ? (
                <span className="crumb-current" aria-current="page">
                  {crumb.title}
                </span>
              ) : (
                <button type="button" className="crumb-link" onClick={() => onCrumb(index)}>
                  {crumb.title}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
