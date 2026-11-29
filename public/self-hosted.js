// Settings of a self-hosted server, which the build reads at startup.
// index.ejs loads this file only for the `OPENTUBEX_SELF_HOSTED=true` build.
//
// `invidious: false` means this server does NOT run its own Invidious API:
// the app uses the public instances list instead (currently only
// https://yt.chocolatemoo53.com, the one instance with its API and CORS
// enabled) and talks to it directly from the browser.
//
// We tried proxying Invidious through this origin first (functions/api/*),
// but the instance rejects the proxy's requests on the paths playback needs
// (/api/v1/videos, the DASH manifest and thumbnails all come back 403),
// while the same requests from a real browser succeed. The browser's own
// requests carry a real User-Agent and TLS fingerprint, so direct calls work.
globalThis.opentubexSelfHosted = Object.freeze({ invidious: false })
