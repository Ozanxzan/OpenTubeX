/**
 * Forwards `/vi/*` to the Invidious server named by `INVIDIOUS_UPSTREAM`.
 *
 * With the Invidious backend the app builds some thumbnail URLs on the API
 * server's origin (`helpers/utils.js`), which in a self-hosted build is this
 * site. Invidious serves them under `/vi/` itself, so the path passes through.
 * Redirects are followed, since the upstream may hand image requests to its
 * image proxy, and a redirect to a third party would leave this origin.
 */

import { forwardToUpstream } from '../_shared/upstream.js'

export async function onRequest(context) {
  return forwardToUpstream(context.request, context.env, { followRedirects: true })
}
