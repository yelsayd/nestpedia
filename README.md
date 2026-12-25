# Knowpedia

A family reader for Wikipedia. Search looks up Simple English first and falls back to English Wikipedia. An article is shown only after a pinned revision has been checked against the parent rules. The check reads `GEMINI_API_KEY` from the environment. Without that key, search and the parent page still run, and article text is not shown.

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open http://localhost:3000. The parent page is behind a PIN. Turn on at least one rule before opening articles.

Set `GEMINI_API_KEY` before trying an article check. The version 1 model is `gemini-3.5-flash-lite`.

Optional: `WIKIMEDIA_USER_AGENT` for the contact string sent to Wikipedia. `GOOGLE_API_KEY` is read only when `GEMINI_API_KEY` is unset.

Local data is stored in `.pglite/`. When `DATABASE_URL` is set, the app uses Postgres.

## Checks

```bash
npm test
```
