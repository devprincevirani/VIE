import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const atkinson = localFont({
  src: "./fonts/atkinson-hyperlegible-next.woff2",
  weight: "200 800",
  variable: "--font-atkinson",
});

export const metadata: Metadata = {
  title: "VIE",
  description: "VIE turns photos into structured data that other software can use.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#14191b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={atkinson.variable}>
      <body>
        <header className="mx-auto flex h-16 w-full max-w-page items-center gap-2.5 px-5 sm:px-8">
          <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
            <path
              d="M3 8.5V3h5.5M15.5 3H21v5.5M21 15.5V21h-5.5M8.5 21H3v-5.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.25"
            />
            <circle cx="12" cy="12" r="3.75" fill="currentColor" />
          </svg>
          <span className="text-title font-bold">VIE</span>
        </header>
        {children}
      </body>
    </html>
  );
}
