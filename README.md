# Sideline · Gaelic football analysis demo

The demo app lives in [`web/`](./web). It includes a review queue, editable
events, a pitch map, browser-local video preview, and CSV/JSON export.

The default video is a 46-second Gaelic football clip by Michael Barera from
[Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Detroit_Wolfetones_v._Cleveland_St._Jarlath%27s_video.ogv),
licensed CC BY-SA 4.0. The bundled MP4 is a format conversion; attribution and
licence details are in [`web/public/media/ATTRIBUTION.txt`](./web/public/media/ATTRIBUTION.txt).
The included timeline entries are manual annotations of this clip. They are
not AI detections or full-match statistics, and player identities/outcomes are
left unassigned where they are unclear. AI event detection is planned but has
not been tested.

## Run locally

```sh
cd web
npm install
npm run dev
```

Edits are saved in the current browser's local storage. Uploaded video previews
are local to the browser and are not uploaded.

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
