# Sideline · Gaelic football analysis demo

The app demonstrates manual event review, event seeking, approximate pitch
locations, a clip timeline, event mix charts, CSV/JSON export, and a feature
status page. On mobile, primary navigation moves to the bottom of the screen.

## Default video and event annotations

The 46-second video is “Detroit Wolfetones v. Cleveland St. Jarlath's video”
by Michael Barera, from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Detroit_Wolfetones_v._Cleveland_St._Jarlath%27s_video.ogv).
It is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
The bundled MP4 is a format conversion; see `public/media/ATTRIBUTION.txt`.
The visible tags are manual annotations of this short clip, not match-wide
statistics. Player IDs and unclear outcomes are left unassigned.

## Experimental AI suggestions

The **AI Suggest** button sends the selected video to the serverless route
`/api/ai-suggest`, which calls Gemini 3.5 Flash-Lite. It accepts MP4/WebM clips
up to 60 seconds and 2.9 MB. Returned suggestions are labelled **AI
experimental**, left in **Needs review**, and saved only in the current
browser. Model confidence is uncalibrated; pitch coordinates and player IDs
are not inferred. No accuracy benchmark has been run.

The route requires these server-only Vercel environment variables:

- `GEMINI_API_KEY` — create a key in [Google AI Studio](https://aistudio.google.com/apikey).
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` — credentials for an
  Upstash Redis database, used for a shared limit of 3 requests per IP every
  15 minutes. The endpoint fails closed if the rate limiter is unavailable.

Add them under the Vercel project's **Settings → Environment Variables** for
Production. Do not expose them with a `VITE_` prefix or commit them. For local
serverless development, run `vercel dev` with the variables in `.env.local`
(ignored by Git). The normal Vite dev server does not run Vercel API functions.

Gemini API pricing is usage-based: the current paid rate is $0.30 per million
input tokens (including video) and $2.50 per million output tokens. A 46-second
clip is roughly $0.0036 in video input tokens, plus output; actual costs vary
with processing and the result. Free-tier data may be used to improve Google's
products; review the [Gemini API terms](https://ai.google.dev/gemini-api/docs/terms)
before submitting footage. Google requires paid services for API clients
available in the EEA, UK, or Switzerland.

## Run locally

```sh
npm install
npm run dev
```

Edits are saved in the current browser's local storage. An optional uploaded
video preview stays in the browser unless you explicitly use **AI Suggest**.
The normal Vite dev server does not run `/api/ai-suggest`; use `vercel dev`
with the documented environment variables to exercise the serverless route.

## Verify

```sh
npm test
npm run lint
npm run build
```

## Deploy to Vercel

Set the Vercel **Root Directory** to `web`. Build command: `npm run build`.
Output directory: `dist`. Configure the AI environment variables above to
enable **AI Suggest**; without them, the endpoint fails closed.
