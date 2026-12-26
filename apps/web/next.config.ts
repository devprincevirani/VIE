import { join } from "node:path";
import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

/** Where Core and Image listen. `next build` saves these addresses, so set them before building. */
const coreUrl = new URL(process.env.CORE_URL ?? "http://127.0.0.1:4000").origin;
const imageUrl = new URL(process.env.IMAGE_URL ?? "http://127.0.0.1:4001").origin;

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js puts small scripts in the page. React needs eval for error details in development only.
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Puts everything the web app needs in one folder, for its container.
  output: "standalone",
  outputFileTracingRoot: join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  // Stop `next dev` from writing AGENTS.md files into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The development badge would cover part of the page on a phone. Errors still show.
  devIndicators: false,
  // The browser uses one address. Core and the photos stay behind the web app.
  rewrites: () =>
    Promise.resolve([{ source: "/api/:path*", destination: `${coreUrl}/api/:path*` }]),
  // For app/files, which passes on the photos.
  env: { IMAGE_ADDRESS: imageUrl },
  // These addresses are signed links. Whoever has one can open the photo.
  logging: { incomingRequests: { ignore: [/^\/files\//] } },
  headers: () =>
    Promise.resolve([
      {
        // Pages and photos. Next.js adds nothing to what a rewrite passes on, so Core sets its own.
        source: "/((?!api/).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        // Only for pages. The API documentation of Core needs its own scripts.
        source: "/((?!api/|files/).*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ]),
};

export default nextConfig;
