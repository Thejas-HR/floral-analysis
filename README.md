# Floral recognition interface

Next.js app: upload a flower or bouquet image, server calls **Google Gemini** with structured JSON, HUD-style UI shows per-species callouts.

## Setup

```bash
npm install
cp .env.example .env.local
# Set GEMINI_API_KEY in .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment

| Variable | Required | Description |
|----------|----------|-------------|
| `GEMINI_API_KEY` | Yes | From [Google AI Studio](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.0-flash`. Set to your Flash 3.1 / preview id if enabled on your key |

## Deploy (e.g. Vercel)

1. Push the repo and import the project.
2. Add `GEMINI_API_KEY` in project **Environment Variables**.
3. Optionally set `GEMINI_MODEL`.

## API

`POST /api/identify` — `multipart/form-data` with field **`image`** (JPEG, PNG, WebP, or GIF). Max size 12 MB.

Returns JSON: `{ flowers: [...], stats: { objects, species } }`.
