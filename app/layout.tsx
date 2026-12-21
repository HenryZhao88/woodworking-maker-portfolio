import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { pageMeta, siteUrl } from "@/lib/site";

// Switzer (Fontshare, free licence): one Swiss sans for titles, text and UI.
const switzer = localFont({
  variable: "--font-body",
  display: "swap",
  src: [
    { path: "./fonts/switzer-400.woff2", weight: "400" },
    { path: "./fonts/switzer-500.woff2", weight: "500" },
    { path: "./fonts/switzer-600.woff2", weight: "600" },
  ],
});
// Zodiak italic (Fontshare): the one contrasting voice, for section headings, the name and captions.
const zodiak = localFont({
  variable: "--font-accent",
  display: "swap",
  src: [
    { path: "./fonts/zodiak-401.woff2", weight: "400", style: "italic" },
    { path: "./fonts/zodiak-400.woff2", weight: "400", style: "normal" },
  ],
});
// Boska (Fontshare): high-contrast display serif for stage names and big numerals.
const boska = localFont({
  variable: "--font-numeral",
  display: "swap",
  src: [{ path: "./fonts/boska-500.woff2", weight: "500" }],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Maker Portfolio · Henry Zhao", template: "%s · Maker Portfolio" },
  ...pageMeta({ path: "/", description: "Henry Zhao's woodworking portfolio from fall 2026: a spoon carved from one block of wood, shown from the first drawing to the oil finish." }),
};

export const viewport: Viewport = { themeColor: "#080609" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Browser extensions (QuillBot, for one) stamp their own attributes on <html> before React
    // loads. This only ignores attribute differences on this one element; mismatches in the
    // page itself are still reported.
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${switzer.variable} ${zodiak.variable} ${boska.variable}`}
      suppressHydrationWarning
    >
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
