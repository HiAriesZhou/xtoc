import type { Metadata } from "next";
import { DM_Sans, Libre_Caslon_Display } from "next/font/google";
import "./globals.css";
import { chromeStoreUrl, extensionRepoUrl, siteUrl } from "@/lib/seo";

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
    default: "XIndex | Reading Map, Highlights & Local Library for X Articles",
    template: "%s | XIndex",
  },
  description:
    "XIndex (formerly XTOC) adds a Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian Markdown or JSON export to X Articles.",
  openGraph: {
    title: "XIndex | Reading Map, Highlights & Local Library for X Articles",
    description:
      "Navigate long X articles with a Reading Map, keep persistent in-place highlights, and export your local library to Obsidian Markdown or JSON.",
    type: "website",
    siteName: "XIndex",
    images: [
      {
        url: "/images/x-toc-social-1280x640.png",
        width: 1280,
        height: 640,
        type: "image/png",
        alt: "XIndex (formerly XTOC): Reading Map, persistent in-place highlights, and local library for X Articles.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    creator: "@AriesZhou",
    images: [
      {
        url: "/images/x-toc-social-1280x640.png",
        alt: "XIndex (formerly XTOC): Reading Map, persistent in-place highlights, and local library for X Articles.",
      },
    ],
    title: "XIndex | Reading Map, Highlights & Local Library for X Articles",
    description:
      "Navigate long X articles with a Reading Map, keep persistent in-place highlights, and export your local library to Obsidian Markdown or JSON.",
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
              name: "XIndex",
              alternateName: "XTOC",
              url: `${siteUrl}/`,
              applicationCategory: "BrowserApplication",
              operatingSystem: "Any (desktop Chrome)",
              softwareRequirements: "Desktop Chrome; supported X/Twitter long-form articles",
              description:
                "A Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian Markdown or JSON export for X Articles.",
              image: `${siteUrl}/images/x-toc-social-1280x640.png`,
              downloadUrl: chromeStoreUrl,
              sameAs: [extensionRepoUrl],
              author: { "@type": "Person", name: "AriesZhou", url: "https://x.com/AriesZhou" },
            }).replace(/</g, "\\u003c"),
          }}
        />
        {children}
      </body>
    </html>
  );
}
