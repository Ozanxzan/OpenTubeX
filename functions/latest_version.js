/**
 * Forwards `/latest_version` to the Invidious server named by
 * `INVIDIOUS_UPSTREAM`.
 *
 * Web downloads go through the instance relay
 * (`helpers/webDownloads.js` builds
 * `/latest_version?id=…&itag=…&local=true` on the instance), and a
 * self-hosted build's instance is its own origin, so the download menu
 * asks this site for that path. The Docker image's Caddyfile passes it
 * to Invidious with everything else outside the app's own files; without
 * this function Cloudflare Pages answers the download with the 404 page.
 * Redirects are left to the browser, as in the Caddyfile: a download
 * navigation follows them cross-origin, filename included.
 */

import { forwardToUpstream } from './_shared/upstream.js'

export async function onRequest(context) {
  return forwardToUpstream(context.request, context.env)
}
