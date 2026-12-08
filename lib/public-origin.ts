// The public origin of a request (https://booking.moovli.app, https://app.moovli.app…).
// Behind nginx, `request.url` / `req.nextUrl.origin` say http(s)://localhost:3001,
// so redirects built from them sent people to localhost. nginx forwards the real
// host and scheme in Host / X-Forwarded-Proto.

export const publicOrigin = (req: Request): string => {
  const h = req.headers;
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  if (!host) return new URL(req.url).origin;
  const proto =
    (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() ||
    (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
};
