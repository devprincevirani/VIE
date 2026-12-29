import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AccountProvider } from "../features/accounts/account-provider";
import { PageGate } from "../features/accounts/page-gate";
import { SiteHeader } from "../features/navigation/site-header";
import { THEME_SCRIPT } from "../features/navigation/theme-script";
import { makeMenu, makePageRules } from "../kit/screens";
import "./globals.css";

const atkinson = localFont({
  src: "./fonts/atkinson-hyperlegible-next.woff2",
  weight: "200 800",
  variable: "--font-atkinson",
});

export const metadata: Metadata = {
  title: "VIE",
  description: "VIE turns photos into structured data that other software can use.",
  // A VIE on the internet is only for the people who have an account.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef2f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1416" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below adds an attribute that the server does not know.
    <html lang="en" className={atkinson.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="pb-18 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:pb-0">
        <AccountProvider>
          <SiteHeader menu={makeMenu()} />
          <PageGate rules={makePageRules()}>{children}</PageGate>
        </AccountProvider>
      </body>
    </html>
  );
}
