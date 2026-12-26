import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SiteHeader } from "../features/navigation/site-header";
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
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
