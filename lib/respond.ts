/** Responses from the public endpoints are never cached by the platform's CDN or by browsers. */
export function noStore(res: Response): Response {
  if (res.headers.has("cache-control")) return res;
  const headers = new Headers(res.headers);
  headers.set("cache-control", "no-store");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** The answer when the server cannot reach its index or its parts are not configured. */
export const unavailable = (body: object) =>
  Response.json(body, { status: 503, headers: { "cache-control": "no-store", "retry-after": "60" } });
