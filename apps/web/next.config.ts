import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

/** Where Core listens. `next build` saves this address, so set it before building. */
const coreUrl = new URL(process.env.CORE_URL ?? "http://127.0.0.1:4000").origin;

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
  poweredByHeader: false,
  // Stop `next dev` from writing AGENTS.md files into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The development badge would cover part of the page on a phone. Errors still show.
  devIndicators: false,
  // The browser uses one address. Core stays behind the web app.
  rewrites: () =>
    Promise.resolve([{ source: "/api/:path*", destination: `${coreUrl}/api/:path*` }]),
  headers: () =>
    Promise.resolve([
      {
        // Core sets the headers of its own answers.
        source: "/((?!api/).*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ]),
};

export default nextConfig;
