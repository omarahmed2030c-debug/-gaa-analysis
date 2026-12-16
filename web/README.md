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
statistics. Player IDs and outcomes are left unassigned when unclear. No AI
detection runs in this demo; detection remains planned until tested.

## Run locally

```sh
npm install
npm run dev
```

Edits are saved in the current browser's local storage. An optional uploaded
video preview stays in the browser and is not sent to a server.

## Verify

```sh
npm test
npm run lint
npm run build
```

## Deploy to Vercel

Set the Vercel **Root Directory** to `web`. Build command: `npm run build`.
Output directory: `dist`. No environment variables are required.
