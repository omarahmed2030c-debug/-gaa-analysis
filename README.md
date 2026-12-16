# Sideline · Gaelic football analysis demo

The demo app lives in [`web/`](./web). It includes a review queue, editable
events, a pitch map, browser-local video preview, and CSV/JSON export.

The default video is a 46-second Gaelic football clip by Michael Barera from
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Detroit_Wolfetones_v._Cleveland_St._Jarlath%27s_video.ogv),
licensed CC BY-SA 4.0. The bundled MP4 is a format conversion; attribution and
licence details are in [`web/public/media/ATTRIBUTION.txt`](./web/public/media/ATTRIBUTION.txt).
The included timeline entries are manual annotations of this clip. They are
not AI detections or full-match statistics, and player identities/outcomes are
left unassigned where they are unclear. The opt-in Gemini **AI Suggest**
integration is Experimental: it can return short-clip candidates for analyst
review, but no accuracy benchmark has been run. Player identification, pitch
calibration, and full-match detection remain Planned.

## Run locally

```sh
cd web
npm install
npm run dev
```

Edits and accepted AI suggestions are saved in this browser's local storage.
Video previews are local unless you explicitly press **AI Suggest**, which
sends the selected short video to Google Gemini for analysis.

## Experimental AI suggestions

The Vercel function `web/api/ai-suggest.ts` calls Gemini 3.5 Flash-Lite using
the server-only `GEMINI_API_KEY`. The feature currently accepts MP4/WebM files
up to 60 seconds and 2.9 MB to fit an inline Gemini request in Vercel's request
limits. Each IP is limited to 3 requests per 15 minutes using Upstash Redis.
Missing rate-limit configuration fails closed; the endpoint does not call
Gemini without it.

Create a Gemini API key in [Google AI Studio](https://aistudio.google.com/apikey)
and add it to the Vercel project's **Settings → Environment Variables** as
`GEMINI_API_KEY` for Production. Create an Upstash Redis database and add
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` there as well. Never
use a `VITE_` prefix for secrets. For local serverless testing, use `vercel dev`
with these values in an ignored `.env.local` file.

Google's current paid Gemini 3.5 Flash-Lite rates are $0.30 per million input
tokens (including video) and $2.50 per million output tokens. A 46-second video
is approximately 12,098 video input tokens at the documented static-video rate
of 263 tokens/second: about $0.0036 input, plus the small output charge. Actual
cost depends on model token usage; the response usage is shown in the UI when
available. Free-tier usage may be used by Google to improve its products, so
use paid billing for footage you do not want submitted under free-tier terms.
review Google's [Gemini API terms](https://ai.google.dev/gemini-api/docs/terms)
and the [current pricing](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite)
before sending footage. Google's terms require paid services for API clients
available in the EEA, UK, or Switzerland.

The returned confidence values are model-reported and uncalibrated. AI results
are unconfirmed review candidates; the integration does not identify players,
estimate pitch coordinates, extract clips, or claim measured accuracy.

## Verify

```sh
cd web
npm test
npm run lint
npm run build
```

## Deploy to Vercel

Import the repository in Vercel and set **Root Directory** to `web`. Vercel
detects Vite automatically; use `npm run build` as the build command and
`dist` as the output directory. No environment variables are required for the
static/manual demo; configure the Gemini and Upstash variables above to enable
AI suggestions. Local edits and uploaded previews are not shared across users
or persisted on the server.
