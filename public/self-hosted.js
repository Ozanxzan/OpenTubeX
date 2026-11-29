// Settings of a self-hosted server, which the build reads at startup.
// index.ejs loads this file only for the `OPENTUBEX_SELF_HOSTED=true` build.
// `invidious: true` means the site serves the Invidious API on its own origin,
// which `functions/api/v1/[[path]].js` does here. Set it to false if the
// deployment is put in front of an Invidious server some other way.
globalThis.opentubexSelfHosted = Object.freeze({ invidious: true })
