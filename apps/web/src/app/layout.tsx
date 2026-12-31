import type { Metadata } from "next";
import { DM_Sans, Libre_Caslon_Display } from "next/font/google";
import "./globals.css";
import {
  authorName,
  authorXHandle,
  authorXUrl,
  chromeStoreUrl,
  extensionRepoUrl,
  siteUrl,
} from "@/lib/seo";

const uiFont = DM_Sans({
  subsets: ["latin"],
  variable: "--font-ui",
  display: "swap",
});

const displayFont = Libre_Caslon_Display({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "XTOC | X Article Table of Contents, Highlights, Bookmarks & Obsidian",
    template: "%s | XTOC",
  },
  description:
    "XTOC is a local-first Chrome extension for X/Twitter Articles: inline table of contents (Reading Map), persistent in-place highlights, local bookmarks, and Obsidian Markdown export.",
  openGraph: {
    title: "XTOC | X Article Table of Contents, Highlights, Bookmarks & Obsidian",
    description:
      "XTOC is a local-first Chrome extension for X/Twitter Articles: inline Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian Markdown export.",
    type: "website",
    siteName: "XTOC",
    images: [
      {
        url: "/images/x-toc-social-1280x640.png",
        width: 1280,
        height: 640,
        type: "image/png",
        alt: "XTOC: inline Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian export for X Articles.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    creator: authorXHandle,
    images: [
      {
        url: "/images/x-toc-social-1280x640.png",
        alt: "XTOC: inline Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian export for X Articles.",
      },
    ],
    title: "XTOC | X Article Table of Contents, Highlights, Bookmarks & Obsidian",
    description:
      "XTOC is a local-first Chrome extension for X/Twitter Articles: inline Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian Markdown export.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" type="image/x-icon" href="/favicon/favicon.ico" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon/favicon-16x16.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/favicon/apple-touch-icon.png" />
        <link rel="manifest" href="/favicon/site.webmanifest" />
      </head>
      <body className={`${uiFont.variable} ${displayFont.variable}`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              "@id": `${siteUrl}/#software`,
              name: "XTOC",
              url: `${siteUrl}/`,
              applicationCategory: "BrowserApplication",
              operatingSystem: "Any (desktop Chrome)",
              softwareRequirements: "Desktop Chrome; supported X/Twitter long-form articles",
              description:
                "XTOC is a local-first Chrome extension for X/Twitter Articles: inline table of contents (Reading Map), persistent in-place highlights, local bookmarks, and Obsidian Markdown export.",
              featureList: [
                "Inline Reading Map table of contents for X Articles with amber highlight dots",
                "Persistent in-place text highlights with notes restored across reloads",
                "Unified local Library for highlights and imported X bookmarks",
                "Obsidian Markdown (.md / ZIP with YAML frontmatter) and JSON v1 export",
                "Opt-in local X Analytics stored in browser IndexedDB",
              ],
              image: `${siteUrl}/images/x-toc-social-1280x640.png`,
              downloadUrl: chromeStoreUrl,
              sameAs: [extensionRepoUrl, chromeStoreUrl],
              author: { "@type": "Person", name: authorName, url: authorXUrl },
            }).replace(/</g, "\\u003c"),
          }}
        />
        {children}
      </body>
    </html>
  );
}
