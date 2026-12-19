// The guard every canvas editor API route starts with (Save, image assets):
// they write into the repo, so they answer only to `next dev`, and only to requests from this
// machine — checked on Host and Origin, which also stops DNS rebinding. An
// Origin that isn't a URL ("null" from a sandboxed frame) counts as not
// local rather than throwing.

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

function isLocalOrigin(origin: string) {
  try {
    return LOCAL.test(new URL(origin).host)
  } catch {
    return false
  }
}

/** A response to send instead when the request isn't allowed; null when it is. */
export function refuseUnlessLocalDev(request: Request): Response | null {
  if (process.env.NODE_ENV !== "development") {
    return new Response(null, { status: 404 })
  }
  const host = request.headers.get("host") ?? ""
  const origin = request.headers.get("origin")
  if (!LOCAL.test(host) || (origin && !isLocalOrigin(origin))) {
    return Response.json({ error: "Only from this machine" }, { status: 403 })
  }
  return null
}
