import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { config } from "./src/config";

/**
 * docs/plan/07 "Security checklist". No nonces: they force every page dynamic and PPR off, so inline
 * scripts (RSC payload, next-themes) need 'unsafe-inline'. Covers come through /_next/image (self).
 * form-action names MAL: without JS, "Link MAL" is a form POST that redirects to its OAuth page.
 */
function contentSecurityPolicy(phase: string) {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return [
    "default-src 'self'",
    // React's dev build evaluates strings for its stack traces.
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // The desktop shell's IPC (docs/plan/10 CSP); without it Tauri falls back to postMessage. Inert in browsers.
    "connect-src 'self' ipc: http://ipc.localhost",
    // The anime PV: a YouTube embed, loaded only after a click (components/media/trailer.tsx).
    "frame-src https://www.youtube-nocookie.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://myanimelist.net",
    "frame-ancestors 'none'",
  ].join("; ");
}

export default function nextConfig(phase: string): NextConfig {
  return {
    output: "standalone",
    poweredByHeader: false,
    cacheComponents: true,
    // Dev only: bottom-left would sit on the desktop shell's sidebar toggle (docs/plan/10).
    devIndicators: { position: "bottom-right" },
    // A MAL XML export upload (docs/plan/03, Import) is bigger than the 1 MB default.
    experimental: {
      serverActions: {
        bodySizeLimit: config.mal.xmlMaxBytes,
        allowedOrigins: [config.auth.proxyHost],
      },
    },
    images: {
      // Every CDN the catalog stores cover URLs for (offline-DB brings the long tail; AniList/MAL are most).
      remotePatterns: config.images.remotePatterns.map((pattern) => ({
        protocol: "https" as const,
        ...pattern,
      })),
      formats: ["image/avif", "image/webp"],
      minimumCacheTTL: config.catalog.imageCacheTtlSeconds,
    },
    headers: () =>
      Promise.resolve([
        {
          source: "/:path*",
          headers: [
            {
              key: "Content-Security-Policy",
              value: contentSecurityPolicy(phase),
            },
            { key: "X-Content-Type-Options", value: "nosniff" },
            {
              key: "Referrer-Policy",
              value: "strict-origin-when-cross-origin",
            },
            // Funnel serves HTTPS only; browsers ignore HSTS over plain http (dev, 127.0.0.1:3100). One year.
            { key: "Strict-Transport-Security", value: "max-age=31536000" },
          ],
        },
      ]),
  };
}
