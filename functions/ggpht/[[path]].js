/**
 * Forwards `/ggpht/*` to the Invidious server named by `INVIDIOUS_UPSTREAM`.
 *
 * The self-hosted web build rewrites YouTube's image hosts to
 * `${own origin}/ggpht/...` (`helpers/api/invidious-feed-parsers.js`), the same
 * way the Docker image's Caddyfile does, so channel avatars and thumbnails stay
 * on one origin. Invidious serves those under `/ggpht/` itself, so the path is
 * passed through unchanged. Redirects are followed, since the upstream may hand
 * image requests to its image proxy, and a redirect to a third party would
 * leave the origin the build is supposed to stay on.
 */

import { forwardToUpstream } from '../_shared/upstream.js'

export async function onRequest(context) {
  return forwardToUpstream(context.request, context.env, { followRedirects: true })
}
