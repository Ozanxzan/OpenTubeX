/**
 * Forwards `/videoplayback` to the Invidious server named by
 * `INVIDIOUS_UPSTREAM`.
 *
 * With video proxying on, the app rewrites each stream URL to the API server's
 * origin and adds a `host` query parameter (`helpers/api/invidious.js`,
 * `getProxyUrl`), which is Invidious' own proxying scheme. A self-hosted build
 * has to answer that path on its own origin, as the Docker image's Caddyfile
 * does by passing it to Invidious.
 */

import { forwardToUpstream } from './_shared/upstream.js'

export async function onRequest(context) {
  return forwardToUpstream(context.request, context.env)
}
