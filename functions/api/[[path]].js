/**
 * Forwards the rest of `/api/*` to the Invidious server named by
 * `INVIDIOUS_UPSTREAM`.
 *
 * `/api/v1/*` has its own function, which Pages routes there first. The app
 * also builds the DASH manifest URL on the API server's origin
 * (`views/Watch/Watch.js` asks for `/api/manifest/dash/id/<videoId>`), so those
 * requests need the same forwarding, the way the Docker image's Caddyfile
 * passes everything outside the app's own files to Invidious.
 */

import { forwardToUpstream } from '../_shared/upstream.js'

export async function onRequest(context) {
  return forwardToUpstream(context.request, context.env, { followRedirects: true })
}
