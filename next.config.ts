import type { NextConfig } from "next";

/**
 * The Permissions-Policy header, built from ONE function so the global string and the
 * worker-app string cannot drift: only the camera token varies. The worker app
 * (/santas-workshop/crew/*) needs the live camera to scan stickers; every other
 * path keeps `camera=()`. permissions-policy.test.ts pins both strings.
 */
function permissionsPolicy(camera: "()" | "(self)"): string {
  return `camera=${camera}, microphone=(), geolocation=(), payment=(self "https://www.zeffy.com"), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), display-capture=()`;
}

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: permissionsPolicy("()") },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // 'wasm-unsafe-eval' is load-bearing — do not remove it without reading this.
      //
      // The HEIC receipt-upload fallback (DECISION-038) decodes iPhone photos in the
      // browser with `libheif-js/wasm-bundle`, which inlines its WASM as base64 and
      // must instantiate it at runtime. Chrome and Firefox refuse to instantiate ANY
      // WebAssembly unless script-src grants 'wasm-unsafe-eval' (or the much broader
      // 'unsafe-eval'). Those browsers have no native HEIC decode, which is the entire
      // reason the WASM fallback exists — so without this token, every Chrome/Firefox
      // admin uploading a phone photo of a receipt fails, and the UI misreports it as a
      // connectivity problem.
      //
      // v1.75.0 (commit 4aea4f8) dropped 'unsafe-eval' as CSP hardening and silently
      // broke exactly that flow for five days; nothing recorded the dependency, so it
      // wasn't re-checked. 'wasm-unsafe-eval' is deliberately used here instead of
      // restoring 'unsafe-eval': it permits WebAssembly compilation ONLY, and still
      // forbids eval() of JavaScript strings, so v1.75.0's hardening is kept.
      //
      // Development only: React's dev tooling (Next 16 devtools, callstack reconstruction
      // for server errors) calls eval() and logs a console error on every page when the
      // policy forbids it. React never uses eval() in production builds, so the token is
      // added only under `next dev` and the production policy above stays exactly as
      // hardened in v1.75.0.
      `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://www.googletagmanager.com`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https: lh3.googleusercontent.com",
      "font-src 'self'",
      "connect-src 'self' https://challenges.cloudflare.com https://www.google-analytics.com https://region1.google-analytics.com",
      "frame-src https://challenges.cloudflare.com https://maps.google.com https://www.google.com https://www.zeffy.com",
      "worker-src 'self' blob:",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // exceljs is loaded from node_modules at run time, not bundled. Its unzipper dependency
  // (pinned >=0.12.5 for GHSA-2756-j7rr-9464) has an optional require of @aws-sdk/client-s3
  // that the bundler cannot resolve; the S3 path is never used here.
  serverExternalPackages: ["exceljs"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      // Santa's Workshop (B-167). These rules MUST stay after the global "/(.*)" rule:
      // when several rules match, a later rule wins for the same header key, which is
      // how the crew path gets camera=(self) while everything else keeps camera=().
      // Measured, not assumed: Phase 5 check L5 (curl -I on the crew path, a token path
      // and /santas-workshop).
      {
        source: "/santas-workshop/crew/:path*",
        headers: [
          { key: "Permissions-Policy", value: permissionsPolicy("(self)") },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
      {
        source: "/santas-workshop/c/:token/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/santas-workshop/f/:token",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/api/santas-workshop/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
  async redirects() {
    return [
      {
        // Poster QR short URL. Temporary (307) so the target can be repointed
        // after printing; the UTM tags live here, not in the printed code.
        source: "/whitecane",
        destination:
          "/white-cane?utm_source=poster&utm_medium=qr&utm_campaign=whitecane&utm_content=fourthfriday",
        permanent: false,
      },
      {
        // The retired Approvals screen (DECISION-130). Temporary (307): a browser
        // caches a 308 indefinitely. Old emailed links (`?txn=...`) land on the
        // Ledger overview instead of a 404; the query is kept and ignored there.
        source: "/admin/ledger/approvals",
        destination: "/admin/ledger",
        permanent: false,
      },
      {
        source: "/admin/ledger/approvals/:path*",
        destination: "/admin/ledger",
        permanent: false,
      },
      {
        // Santa's Workshop poster QR short URL. Temporary (307), year-free UTM
        // tags: the printed code outlives the year (DECISION-119 reasoning).
        source: "/santasworkshop",
        destination:
          "/santas-workshop?utm_source=poster&utm_medium=qr&utm_campaign=santasworkshop",
        permanent: false,
      },
      {
        // The retired DECISION-118 prototype. Fixed same-origin target path; any incoming
        // query string is forwarded to it and ignored by the page (it reads no query).
        source: "/santas-workshop/preview/:path*",
        destination: "/santas-workshop",
        permanent: false,
      },
      {
        source: "/contact",
        destination: "/connect",
        permanent: true,
      },
      {
        source: "/what-we-do",
        destination: "/mission",
        permanent: true,
      },
      {
        source: "/our-cause",
        destination: "/mission",
        permanent: true,
      },
      {
        source: "/our-mission",
        destination: "/mission",
        permanent: true,
      },
      {
        source: "/our-organization",
        destination: "/about",
        permanent: true,
      },
      {
        source: "/upcoming-events",
        destination: "/events",
        permanent: true,
      },
      {
        source: "/lions-member-area",
        destination: "/members",
        permanent: true,
      },
      {
        source: "/lions-member-area-old",
        destination: "/members",
        permanent: true,
      },
      {
        source: "/team/:slug",
        destination: "/about",
        permanent: true,
      },
      {
        source: "/pulledporkdinner",
        destination: "/events",
        permanent: true,
      },
      {
        source: "/thank-you",
        destination: "/",
        permanent: true,
      },
    ];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
    // Next.js 16 defaults to denying a query string on ANY local (same-
    // origin) next/image src unless images.localPatterns is configured —
    // site-review-fixes Batch 3's event-image serve route
    // (GET /api/public/events/[id]/image) is versioned via a `?v=` cache-
    // buster, so it needs an explicit allow. The second entry reproduces
    // the framework's implicit prior default (no query string) for every
    // other local image path, since configuring localPatterns at all
    // replaces that default rather than extending it.
    localPatterns: [
      { pathname: "/api/public/events/**" },
      { pathname: "**", search: "" },
    ],
  },
};

export default nextConfig;
