import type { Metadata } from "next";

export const siteUrl = "https://xtoc.arieszhou.com";
export const chromeStoreUrl =
  "https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb";
export const extensionRepoUrl = "https://github.com/HiAriesZhou/xtoc";
export const websiteRepoUrl = "https://github.com/HiAriesZhou/xtoc/tree/main/apps/web";

export const viewPaths = {
  home: "/",
  article: "/article",
  clips: "/highlights",
  docs: "/docs",
} as const;

export const viewMeta = {
  home: {
    title: "XIndex | Reading Map, Highlights & Local Library for X Articles",
    description:
      "XIndex (formerly XTOC) adds a Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian Markdown or JSON export to X Articles. 100% local in Chrome.",
  },
  article: {
    title: "Interactive Reading Map & Highlights Demo | XIndex",
    description:
      "Try XIndex on a sample X article: navigate headings with highlight dots, highlight passages in place, edit notes in the popover, and jump back from your library.",
  },
  clips: {
    title: "Highlights & Library Demo | XIndex",
    description:
      "Try the XIndex Highlights and unified Library workflow with sample content, separate from your browser extension data.",
  },
  docs: {
    title: "How XIndex Works | Reading Map, Highlights & Obsidian Export",
    description:
      "Learn how XIndex builds an inline Reading Map on X articles, restores in-place highlights, organizes bookmarks locally, and exports Obsidian Markdown or JSON.",
  },
} as const;

export type SiteView = keyof typeof viewPaths;

export function pageMetadata(view: SiteView): Metadata {
  const { title, description } = viewMeta[view];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: viewPaths[view] },
    robots: { index: view === "home" || view === "docs", follow: true },
    openGraph: {
      title,
      description,
      url: viewPaths[view],
      type: "website",
      siteName: "XIndex",
      images: [
        {
          url: "/images/x-toc-social-1280x640.png",
          width: 1280,
          height: 640,
          alt: "XIndex (formerly XTOC): Reading Map, persistent in-place highlights, and local library for X Articles",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      creator: "@AriesZhou",
      title,
      description,
      images: ["/images/x-toc-social-1280x640.png"],
    },
  };
}
