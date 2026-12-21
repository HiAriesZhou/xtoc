import type { Metadata } from "next";
import { DM_Sans, Libre_Caslon_Display } from "next/font/google";
import "./globals.css";
import { siteUrl } from "@/lib/seo";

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
    default: "XTOC | Navigate and Highlight X Articles",
    template: "%s | XTOC",
  },
  description:
    "Jump between sections in long X articles, highlight useful passages in the article, and export them as Markdown or JSON.",
  openGraph: {
    title: "XTOC | Navigate and Highlight X Articles",
    description: "Keep article structure visible. Highlight useful passages in the article.",
    type: "website",
    siteName: "XTOC",
    images: [{
      url: "/images/x-toc-social-1280x640.png",
      width: 1280,
      height: 640,
      type: "image/png",
      alt: "XTOC demo: navigate an article with a collapsible pinned table of contents and save selected passages locally.",
    }],
  },
  twitter: {
    card: "summary_large_image",
    creator: "@AriesZhou",
    images: [{
      url: "/images/x-toc-social-1280x640.png",
      alt: "XTOC demo: navigate an article with a collapsible pinned table of contents and save selected passages locally.",
    }],
    title: "XTOC | Navigate and Highlight X Articles",
    description: "Keep article structure visible. Highlight useful passages in the article.",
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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org", "@type": "SoftwareApplication",
          "@id": `${siteUrl}/#software`, name: "XTOC",
          url: `${siteUrl}/`, applicationCategory: "BrowserApplication",
          operatingSystem: "Any (desktop Chrome)",
          softwareRequirements: "Desktop Chrome; supported X/Twitter long-form articles",
          description: "A table of contents for X Articles with local highlights, tags, notes, and Markdown or JSON export.",
          image: `${siteUrl}/images/x-toc-social-1280x640.png`,
          downloadUrl: "https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp",
          sameAs: ["https://github.com/HiAriesZhou/xtoc"],
          author: { "@type": "Person", name: "AriesZhou", url: "https://x.com/AriesZhou" },
        }).replace(/</g, "\\u003c") }} />
        {children}
      </body>
    </html>
  );
}
