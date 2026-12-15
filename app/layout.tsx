import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/inter/opsz.css";
import "@/styles/globals.css";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { parseTheme, THEME_COOKIE } from "@/lib/ui/theme";

export const metadata: Metadata = {
  title: { default: "Vantage", template: "%s | Vantage" },
  description: "Privacy-first personal finance dashboard with explainable cash-flow forecasts.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#101827" },
    { media: "(prefers-color-scheme: light)", color: "#f3f9f6" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="en-ZA" data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
