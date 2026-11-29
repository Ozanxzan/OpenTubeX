/**
 * Forwards `/api/v1/*` to the Invidious server named by `INVIDIOUS_UPSTREAM`.
 *
 * The self-hosted web build calls this path on its own origin, so this is the
 * whole API surface it needs: search, video, channel, playlist, comments,
 * captions, storyboards, and the rest of `/api/v1`.
 */

import { forwardToUpstream } from '../../_shared/upstream.js'

export async function onRequest(context) {
  return forwardToUpstream(context.request, context.env)
}
