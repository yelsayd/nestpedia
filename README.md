# Nestpedia

A family reader for Wikipedia. Search and article reading use English Wikipedia. If no switch is on and the custom rules box is empty, an article opens without an AI check. If any switch is on, or custom rules are not empty, the title and lead of the pinned revision are checked before the article is shown. A failing or unsure core blocks the whole article. A passing core shows the later sections as well.

An image is shown only when it has a caption or alt text. An image with neither caption nor alt text is left out. The file license, and the credit when the license requires one, are shown with the image. If the license cannot be shown, the image is left out. A caption or alt text in the lead is part of the core text being judged.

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

## iPad app

The iPad app keeps the reader on the device. It does not need the laptop server. The Gemini key is stored in the iPad Keychain, not in the web bundle or the local database.

```bash
npm install
npm run prepare:ios
```

On a Mac, open `ios/App/App.xcodeproj` in Xcode, sign the Nestpedia target, and install it on the iPad. This repository can build the web bundle and generate the iOS project on Linux. The Xcode compile and iPad install still need a Mac and the iPad.

On the iPad, open Parent, choose a PIN, unlock, and paste the Gemini key. To reset a forgotten PIN, delete Nestpedia and install it again. Then choose a new PIN and paste the Gemini key again. A leftover key from the previous install is discarded. It is not shown, and it does not unlock the parent page.
