# Sideline · Gaelic football analysis demo

The demo app lives in [`web/`](./web). It includes a review queue, editable
events, a pitch map, browser-local video preview, and CSV/JSON export.

All initial entries are explicitly labelled **sample** and are illustrative
only. This repository does not contain a video under `/samples`; no kickout
detection experiment has been run and no AI-generated event results are shown.

## Run locally

```sh
cd web
npm install
npm run dev
```

Edits are saved in the current browser's local storage. Video preview is local
to the browser and does not upload footage.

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
`dist` as the output directory. No environment variables are required for
this static demo. Local edits and uploaded previews are not shared across
users or persisted on the server.
