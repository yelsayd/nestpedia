"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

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
  displays: Array<{ title: string; wiki: string; revision_id: number; opened_at: string }>;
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

  async function refreshStatus() {
    const response = await fetch("/api/parent/status");
    const body = (await response.json()) as { pinSet: boolean; unlocked: boolean };
    setPinSet(body.pinSet);
    setUnlocked(body.unlocked);
    if (body.unlocked) await loadState();
  }

  async function loadState() {
    const response = await fetch("/api/parent/rules");
    if (!response.ok) {
      setUnlocked(false);
      return;
    }
    setState((await response.json()) as ParentState);
  }

  useEffect(() => {
    refreshStatus().catch(() => setError("The parent page could not load."));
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

  async function save() {
    if (!state) return;
    setSaved("");
    const response = await fetch("/api/parent/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ switches: state.switches, custom: state.custom }),
    });
    if (!response.ok) {
      setError("The rules were not saved.");
      return;
    }
    setSaved("Saved. The next article open uses these rules.");
    await loadState();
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
    <main className="shell">
      <div className="top">
        <h1 className="brand">Parent</h1>
        <Link className="quiet" href="/">
          Reader
        </Link>
      </div>

      {pinSet === null ? <p className="note">Loading</p> : null}

      {pinSet !== null && !unlocked ? (
        <section className="panel">
          <h2>{pinSet ? "Enter the PIN" : "Choose a parent PIN"}</h2>
          <p className="note">The switches, custom rules, and reading log stay behind this PIN.</p>
          <input
            className="pin"
            inputMode="numeric"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            autoComplete="off"
          />
          <div className="actions">
            <button type="button" className="primary" onClick={() => submitPin(pinSet ? "unlock" : "setup")}>
              {pinSet ? "Unlock" : "Save PIN"}
            </button>
          </div>
          {error ? <p className="error">{error}</p> : null}
        </section>
      ) : null}

      {unlocked && state ? (
        <>
          <section className="panel">
            <h2>Gemini API key</h2>
            <p className="note">
              The article check uses this key on the server. The child never sees it, and this page does not show the
              saved key again. A key saved here is used before GEMINI_API_KEY in the environment.
            </p>
            {state.geminiConfigured ? (
              <p className="note">
                {state.geminiSource === "parent"
                  ? `A key is saved, ending in ${state.geminiHint}.`
                  : "A key is set in the environment."}
              </p>
            ) : (
              <p className="note">
                No key is set. Search still works. An article stays on the loading screen and then returns, because
                unchecked Wikipedia text is not shown.
              </p>
            )}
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
              {state.geminiSource === "parent" ? (
                <button type="button" className="quiet" onClick={clearKey}>
                  Remove saved key
                </button>
              ) : null}
            </div>
            {keyNote ? <p className="note">{keyNote}</p> : null}
          </section>

          <section className="panel">
            <h2>Rules</h2>
            <p className="note">
              These switches start off. They are a suggestion, not a saved family decision, until you turn them on and
              save. At least one switch or a custom rule must be on before an article can open. The check does not
              receive a child&apos;s age. Rules version {state.version}.
            </p>
            {state.starter.map((item) => (
              <label className="switch" key={item.id}>
                <input
                  type="checkbox"
                  checked={state.switches[item.id] === true}
                  onChange={(event) =>
                    setState({
                      ...state,
                      switches: { ...state.switches, [item.id]: event.target.checked },
                    })
                  }
                />
                <span>
                  {item.label}
                  <small>{item.rule}</small>
                </span>
              </label>
            ))}
            <label>
              Custom rules
              <textarea
                rows={5}
                value={state.custom}
                onChange={(event) => setState({ ...state, custom: event.target.value })}
              />
            </label>
            <div className="actions">
              <button type="button" className="primary" onClick={save}>
                Save rules
              </button>
              <button type="button" className="quiet" onClick={lock}>
                Lock
              </button>
            </div>
            {saved ? <p className="note">{saved}</p> : null}
            {error ? <p className="error">{error}</p> : null}
          </section>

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
            <h3>Searches</h3>
            <LogTable
              rows={state.searches.map((row) => [when(row.created_at), row.query, titleList(row.titles)])}
              headings={["Time", "Query", "Titles shown"]}
            />
            <h3>Articles opened</h3>
            <LogTable
              rows={state.displays.map((row) => [
                when(row.opened_at),
                row.title,
                `${row.wiki} · revision ${row.revision_id}`,
              ])}
              headings={["Time", "Title", "Edition"]}
            />
            <h3>Reading time</h3>
            <LogTable
              rows={state.reading.map((row) => [row.title, row.wiki, `${row.seconds}s`])}
              headings={["Title", "Edition", "Time"]}
            />
            <h3>Blocks</h3>
            <LogTable
              rows={state.blocks.map((row) => [when(row.created_at), row.title, row.reason])}
              headings={["Time", "Title", "Reason"]}
            />
          </section>
        </>
      ) : null}
    </main>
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

function LogTable({ headings, rows }: { headings: string[]; rows: string[][] }) {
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
              <td key={cellIndex}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
