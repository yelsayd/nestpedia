"use client";

import Link from "next/link";

function BookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M5 4h6a3 3 0 0 1 3 3v13a3 3 0 0 0-3-2H5V4zm8 3a3 3 0 0 1 3-3h3v12h-3a3 3 0 0 0-3 2V7z"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1zm2 0h6V8a3 3 0 0 0-6 0v2z"
      />
    </svg>
  );
}

export function AppHeader({ mode }: { mode: "reader" | "parent" }) {
  async function leaveParent() {
    await fetch("/api/parent/leave", { method: "POST", keepalive: true });
  }

  function openReaderHome() {
    sessionStorage.removeItem("nestpedia_query");
    window.dispatchEvent(new Event("nestpedia-clear-search"));
    if (mode === "parent") void leaveParent();
  }

  return (
    <header className={mode === "parent" ? "site-header parent-header" : "site-header"}>
      <div className="site-header-inner">
        <div className="brand-row">
          <Link className="brand" href="/" onClick={openReaderHome}>
            Nestpedia
          </Link>
          {mode === "parent" ? <span className="mode-label">Parent view</span> : null}
        </div>
        {mode === "parent" ? (
          <Link className="reader-return" href="/" onClick={() => void leaveParent()}>
            <BookIcon />
            Go to reader view &gt;
          </Link>
        ) : (
          <Link className="parent-entry" href="/parent">
            <LockIcon />
            Parent
          </Link>
        )}
      </div>
    </header>
  );
}
