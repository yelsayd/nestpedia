# Nestpedia

A family reader for Wikipedia. Search looks up Simple English first and falls back to English Wikipedia. If no switch is on and the custom rules box is empty, an article opens without an AI check. If any switch is on, or custom rules are not empty, the pinned revision is checked before the article is shown.

An image is shown only when it has a caption or alt text, and only when that text passes the active filters. An image with neither caption nor alt text is left out. The image file is not loaded until that text check has passed. The file license, and the credit when the license requires one, are shown with the image. If the license cannot be shown, the image is left out.

The parent can paste a Gemini API key on the parent settings page, behind the PIN. The check also reads `GEMINI_API_KEY` from the environment when no key is saved. A key is needed only when a check is required.

## Run locally

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open http://localhost:3000. The parent page is behind a PIN.

The version 1 model is `gemini-3.5-flash-lite`.

Optional: `WIKIMEDIA_USER_AGENT` for the contact string sent to Wikipedia. `GOOGLE_API_KEY` is read only when no saved key and no `GEMINI_API_KEY` are set.

Local data is stored in `.pglite/`. When `DATABASE_URL` is set, the app uses Postgres.

## Checks

```bash
npm test
```
