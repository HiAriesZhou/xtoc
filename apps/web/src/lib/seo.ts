import type { Metadata } from "next";

export const siteUrl = "https://xtoc.arieszhou.com";
export const chromeStoreUrl =
  "https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb";
export const extensionRepoUrl = "https://github.com/HiAriesZhou/xtoc";
export const websiteRepoUrl = "https://github.com/HiAriesZhou/xtoc/tree/main/apps/web";
export const authorName = "WenXuan";
export const authorXHandle = "@heywenxuan";
export const authorXUrl = "https://x.com/heywenxuan";

export const viewPaths = {
  home: "/",
  article: "/article",
  clips: "/highlights",
  docs: "/docs",
} as const;

export const viewMeta = {
  home: {
    title: "XTOC | X Article Table of Contents, Highlights, Bookmarks & Obsidian",
    description:
      "XTOC is a local-first Chrome extension for X/Twitter Articles: inline table of contents (Reading Map), persistent in-place highlights, local bookmarks, and Obsidian Markdown export.",
  },
  article: {
    title: "Interactive Reading Map & Highlights Demo | XTOC",
    description:
      "Try XTOC on a sample X article: navigate headings with highlight dots, highlight passages in place, edit notes in the popover, and jump back from your library.",
  },
  clips: {
    title: "Highlights & Library Demo | XTOC",
    description:
      "Try the XTOC Highlights and unified Library workflow with sample content, separate from your browser extension data.",
  },
  docs: {
    title: "How XTOC Works | Reading Map, Highlights & Obsidian Export",
    description:
      "Learn how XTOC builds an inline Reading Map table of contents on X articles, restores in-place highlights, organizes bookmarks locally, and exports Obsidian Markdown or JSON.",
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
      siteName: "XTOC",
      images: [
        {
          url: "/images/x-toc-social-1280x640.png",
          width: 1280,
          height: 640,
          alt: "XTOC: inline Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian export for X Articles",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      creator: authorXHandle,
      title,
      description,
      images: ["/images/x-toc-social-1280x640.png"],
    },
  };
}
