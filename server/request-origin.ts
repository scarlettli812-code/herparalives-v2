import "server-only";

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return (
    request.headers.get("sec-fetch-site") !== "cross-site" &&
    (!origin || origin === new URL(request.url).origin)
  );
}

// Next may construct request.url with the listening hostname. Browser POSTs
// still need a matching explicit Origin and must never be cross-site.
export function sameBrowserOrigin(request: Request) {
  const destination = new URL(request.url);
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  return request.headers.get("sec-fetch-site") !== "cross-site" &&
    (origin === destination.origin || Boolean(host && origin === destination.protocol + "//" + host));
}
