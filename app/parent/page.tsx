"use client";

import { useEffect, useRef, useState } from "react";
import { AppHeader } from "../AppHeader";

type Starter = { id: string; label: string; rule: string };
type ParentState = {
  switches: Record<string, boolean>;
  custom: string;
  version: number;
  rulesActive: boolean;
  geminiConfigured: boolean;
  geminiSource: "parent" | "environment" | "none";
  geminiHint: string;
  starter: Starter[];
  searches: Array<{ query: string; titles: string[] | string; created_at: string }>;
  displays: Array<{ title: string; wiki: string; revision_id: number; article_url: string | null; opened_at: string }>;
  reading: Array<{ wiki: string; title: string; seconds: number }>;
  blocks: Array<{ title: string; wiki: string; revision_id: number; reason: string; created_at: string }>;
};

function when(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export default function ParentPage() {
  const [pinSet, setPinSet] = useState<boolean | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<ParentState | null>(null);
  const [saved, setSaved] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keyNote, setKeyNote] = useState("");
  const [page, setPage] = useState<"rules" | "searches" | "reading">("rules");
  const [savedCustom, setSavedCustom] = useState("");
  const latest = useRef<ParentState | null>(null);

  async function refreshStatus() {
    const response = await fetch("/api/parent/status");
    const body = (await response.json()) as { pinSet: boolean; unlocked: boolean };
    setPinSet(body.pinSet);
    setUnlocked(body.unlocked);
    if (body.unlocked) {
      await fetch("/api/parent/resume", { method: "POST" });
      await loadState();
    }
  }

  async function loadState() {
    const response = await fetch("/api/parent/rules");
    if (!response.ok) {
      setUnlocked(false);
      return;
    }
    const next = (await response.json()) as ParentState;
    latest.current = next;
    setState(next);
    setSavedCustom(next.custom);
  }

  useEffect(() => {
    refreshStatus().catch(() => setError("The parent page could not load."));
    const resume = () => {
      void fetch("/api/parent/resume", { method: "POST" });
    };
    resume();
    const leave = () => {
      navigator.sendBeacon("/api/parent/leave");
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);

  async function submitPin(mode: "setup" | "unlock") {
    setError("");
    const response = await fetch(mode === "setup" ? "/api/parent/setup" : "/api/parent/unlock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "The PIN was not accepted.");
      return;
    }
    setPin("");
    setUnlocked(true);
    setPinSet(true);
    await loadState();
  }

  async function persistRules(next: ParentState) {
    setSaved("");
    setError("");
    const response = await fetch("/api/parent/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ switches: next.switches, custom: next.custom }),
    });
    const body = (await response.json().catch(() => null)) as { version?: number; rulesActive?: boolean } | null;
    if (!response.ok || !body) {
      setError("The rules were not saved.");
      return false;
    }
    setState((current) => {
      if (!current) return current;
      const updated = { ...current, version: body.version ?? current.version, rulesActive: body.rulesActive ?? current.rulesActive };
      latest.current = updated;
      return updated;
    });
    setSaved("Rules saved.");
    return true;
  }

  function saveSwitches(next: ParentState) {
    const persisted = { ...next, custom: savedCustom };
    latest.current = { ...next };
    setState(next);
    void persistRules(persisted);
  }

  async function saveCustom() {
    if (!state || state.custom === savedCustom) return;
    const next = { ...state, custom: state.custom };
    if (await persistRules(next)) setSavedCustom(next.custom);
  }

  async function saveKey() {
    setKeyNote("");
    setError("");
    const response = await fetch("/api/parent/key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: apiKey }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "The key was not saved.");
      return;
    }
    setApiKey("");
    setKeyNote("Key saved.");
    await loadState();
  }

  async function clearKey() {
    setKeyNote("");
    await fetch("/api/parent/key", { method: "DELETE" });
    setApiKey("");
    setKeyNote("Saved key removed.");
    await loadState();
  }

  async function clearLog() {
    await fetch("/api/parent/rules", { method: "DELETE" });
    await loadState();
  }

  async function lock() {
    await fetch("/api/parent/lock", { method: "POST" });
    setUnlocked(false);
    setState(null);
  }

  return (
    <>
      <AppHeader mode="parent" />
      <main className={unlocked && state ? "parent-layout" : "shell"}>

      {pinSet === null ? <p className="note">Loading</p> : null}

      {pinSet !== null && !unlocked ? (
        <form
          className="panel"
          onSubmit={(event) => {
            event.preventDefault();
            void submitPin(pinSet ? "unlock" : "setup");
          }}
        >
          <h2>{pinSet ? "Enter the PIN" : "Choose a parent PIN"}</h2>
          <p className="note">The switches, custom rules, and reading log stay behind this PIN.</p>
          <input
            className="pin"
            inputMode="numeric"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            autoComplete="off"
            autoFocus
          />
          <div className="actions">
            <button type="submit" className="primary">
              {pinSet ? "Unlock" : "Save PIN"}
            </button>
          </div>
          {error ? <p className="error">{error}</p> : null}
        </form>
      ) : null}

      {unlocked && state ? (
        <>
          <nav className="parent-sidebar" aria-label="Parent pages">
            <button type="button" className={page === "rules" ? "current" : undefined} onClick={() => setPage("rules")}>
              Rules
            </button>
            <button type="button" className={page === "searches" ? "current" : undefined} onClick={() => setPage("searches")}>
              Searches
            </button>
            <button type="button" className={page === "reading" ? "current" : undefined} onClick={() => setPage("reading")}>
              Reading log
            </button>
          </nav>
          <div className="parent-main">
          {page === "rules" ? (
          <>
          <section className="panel">
            <h2>Gemini API key</h2>
            <p className="note">
              The article check uses this key on the server. The child never sees it, and this page does not show the
              saved key again. A key saved here is used before GEMINI_API_KEY in the environment.
            </p>
            {state.geminiSource === "parent" ? (
              <>
                <p className="note">A key is saved, ending in {state.geminiHint}.</p>
                <div className="actions">
                  <button type="button" className="quiet" onClick={clearKey}>
                    Remove saved key
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="note">
                  {state.geminiSource === "environment"
                    ? "A key is set in the environment. You can save a different key here."
                    : "No key is set. Search still works. An article stays on the loading screen and then returns, because unchecked Wikipedia text is not shown."}
                </p>
                <input
                  className="pin"
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                <div className="actions">
                  <button type="button" className="primary" onClick={saveKey}>
                    Save key
                  </button>
                </div>
              </>
            )}
            {keyNote ? <p className="note">{keyNote}</p> : null}
          </section>

          <section className="panel">
            <h2>Rules</h2>
            <p className="note">On blocks that topic. Off allows it.</p>
            {state.starter.map((item) => {
              const on = state.switches[item.id] === true;
              const toggle = () =>
                saveSwitches({
                  ...state,
                  switches: { ...state.switches, [item.id]: !on },
                });
              return (
                <div className="switch" key={item.id} onClick={toggle}>
                  <button
                    type="button"
                    className={on ? "slider on" : "slider"}
                    role="switch"
                    aria-checked={on}
                    aria-label={`${item.label}. ${on ? "On, blocked" : "Off, allowed"}`}
                  >
                    <span className="slider-knob" />
                  </button>
                  <span>
                    {item.label}
                    <small>{on ? "On: blocked." : "Off: allowed."} {item.rule}</small>
                  </span>
                </div>
              );
            })}
            <div className="custom-rules-head">
              <label htmlFor="custom-rules">Custom rules</label>
              <button
                type="button"
                className="primary"
                disabled={state.custom === savedCustom}
                onClick={() => void saveCustom()}
              >
                Save
              </button>
            </div>
            <textarea
              id="custom-rules"
              rows={5}
              value={state.custom}
              onChange={(event) => setState({ ...state, custom: event.target.value })}
            />
            <div className="actions">
              <button type="button" className="quiet" onClick={lock}>
                Lock
              </button>
            </div>
            {saved ? <p className="note">{saved}</p> : null}
            {error ? <p className="error">{error}</p> : null}
          </section>
          </>
          ) : null}

          {page === "searches" ? (
          <section className="panel">
            <h2>Searches</h2>
            <LogTable
              rows={state.searches.map((row) => [when(row.created_at), row.query, titleList(row.titles)])}
              headings={["Time", "Query", "Titles shown"]}
            />
            <h3>Blocks</h3>
            <LogTable
              rows={state.blocks.map((row) => [when(row.created_at), row.title, row.reason])}
              headings={["Time", "Title", "Reason"]}
            />
          </section>
          ) : null}

          {page === "reading" ? (
          <section className="panel">
            <h2>Reading log</h2>
            <p className="note">
              This log stays on the family system. It is not sent to Wikipedia or to the model. You can delete it here.
              Treat it as a record of a child&apos;s reading.
            </p>
            <div className="actions">
              <button type="button" className="quiet" onClick={clearLog}>
                Delete the log
              </button>
            </div>
            <h3>Articles opened</h3>
            <LogTable
              rows={state.displays.map((row) => [
                when(row.opened_at),
                row.title,
                row.article_url ? { href: row.article_url, text: row.article_url } : `${row.wiki} · revision ${row.revision_id}`,
              ])}
              headings={["Time", "Title", "Revision"]}
            />
            <h3>Reading time</h3>
            <LogTable
              rows={state.reading.map((row) => [row.title, row.wiki, `${row.seconds}s`])}
              headings={["Title", "Edition", "Time"]}
            />
          </section>
          ) : null}
          </div>
        </>
      ) : null}
      </main>
    </>
  );
}

function titleList(value: string[] | string): string {
  if (Array.isArray(value)) return value.join(", ");
  try {
    const parsed = JSON.parse(value) as string[];
    return Array.isArray(parsed) ? parsed.join(", ") : value;
  } catch {
    return value;
  }
}

type LogCell = string | { href: string; text: string };

function LogTable({ headings, rows }: { headings: string[]; rows: LogCell[][] }) {
  if (rows.length === 0) return <p className="note">None yet.</p>;
  return (
    <table>
      <thead>
        <tr>
          {headings.map((heading) => (
            <th key={heading}>{heading}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex}>
                {typeof cell === "string" ? (
                  cell
                ) : (
                  <a href={cell.href} target="_blank" rel="noreferrer">
                    {cell.text}
                  </a>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
