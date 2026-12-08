import type { NextConfig } from "next";

// Headers on every page and API answer. MyGCOFLA is never framed, never sniffed, and never leaks a
// link (the owner's private ?t= link included) to another site through the Referer header.
// camera=(self) keeps the door open for the in-app QR scanner; everything else is off.
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
];

const config: NextConfig = {
  // PGlite is only for local runs and tests; keep it out of the server bundle's tracing surprises.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default config;
