export type DemoSection = {
  id: string;
  title: string;
  paragraphs: string[];
};

export type DemoHighlight = {
  id: string;
  articleId: string;
  sectionId: string;
  text: string;
  tags: string[];
  note: string;
  createdAt: string;
  sample?: boolean;
};

export type DemoBookmark = {
  id: string;
  title: string;
  authorName: string;
  authorHandle: string;
  url: string;
  type: "article" | "post";
  publishedAt: string;
  savedAt: string;
  tags: string[];
  summary: string;
  readingMinutes: number;
};

export const DEMO_ARTICLE_ID = "article_203901120001";

export const demoSections: DemoSection[] = [
  {
    id: "sec-attention",
    title: "Why long reads break on a timeline",
    paragraphs: [
      "Long-form writing on X arrives inside a feed built for quick reactions. Once you scroll past the opening screen, there is no sense of how long the argument runs or where a specific claim lives.",
      "Good reading is not about remembering every paragraph. It is about seeing the structure and knowing exactly where to return when an idea connects later.",
    ],
  },
  {
    id: "sec-reading-map",
    title: "Keep a Reading Map beside the prose",
    paragraphs: [
      "An inline table of contents turns a wall of text into a navigable map. XIndex places the Reading Map at the top of X's right column, or in the margin beside Focus mode, matching X's own theme without covering a single word.",
      "As you mark key sentences, each heading in the Reading Map lights up with an amber highlight dot so you can scan where your notes live before scrolling.",
    ],
  },
  {
    id: "sec-highlights",
    title: "Highlight in place, never lose context",
    paragraphs: [
      "Selecting any passage lets you highlight it directly on the page. When you reload or revisit the article weeks later, XIndex restores every mark from local browser storage.",
      "Click any highlight on the page to edit a short note, remove the mark, or jump straight to that passage inside your local Library.",
    ],
  },
  {
    id: "sec-library",
    title: "One unified library, owned locally",
    paragraphs: [
      "Highlights and saved posts belong together. Opening an article in XIndex Library shows its metadata, full saved text, and every linked highlight in one detail drawer, ready to jump back to the exact line on X.",
      "Export a single article as an Obsidian-ready Markdown note with clean YAML frontmatter, or export your full library as a Markdown ZIP or JSON archive. Everything stays in your browser.",
    ],
  },
];

export const demoBookmarks: DemoBookmark[] = [
  {
    id: DEMO_ARTICLE_ID,
    title: "The art of keeping your place on X",
    authorName: "XIndex Notes",
    authorHandle: "@xindex_demo",
    url: "https://x.com/xindex_demo/article/203901120001",
    type: "article",
    publishedAt: "2026-12-10",
    savedAt: "2026-12-18",
    tags: ["reading", "workflow", "local-first"],
    summary:
      "How an inline Reading Map, persistent in-place highlights, and a unified local library turn long X articles into lasting research notes.",
    readingMinutes: 4,
  },
  {
    id: "article_203899410002",
    title: "Designing quiet tools inside noisy feeds",
    authorName: "Elena Park",
    authorHandle: "@elenapark",
    url: "https://x.com/elenapark/article/203899410002",
    type: "article",
    publishedAt: "2026-11-29",
    savedAt: "2026-12-14",
    tags: ["design", "interface"],
    summary:
      "Notes on stable geometry, respecting the host surface's theme, and keeping secondary features behind progressive disclosure.",
    readingMinutes: 6,
  },
  {
    id: "article_203887100003",
    title: "Why Markdown with YAML frontmatter ages well",
    authorName: "Marcus Lin",
    authorHandle: "@marcuslin",
    url: "https://x.com/marcuslin/status/203887100003",
    type: "post",
    publishedAt: "2026-11-18",
    savedAt: "2026-12-11",
    tags: ["obsidian", "notes"],
    summary:
      "Plain-text notes with predictable frontmatter keys survive tool changes and let you grep ten years of reading in milliseconds.",
    readingMinutes: 2,
  },
];

export const initialDemoHighlights: DemoHighlight[] = [
  {
    id: "hl-demo-1",
    articleId: DEMO_ARTICLE_ID,
    sectionId: "sec-attention",
    text: "Good reading is not about remembering every paragraph. It is about seeing the structure and knowing exactly where to return when an idea connects later.",
    tags: ["reading"],
    note: "Core framing for why structure beats endless bookmark folders.",
    createdAt: "2026-12-18T09:15:00.000Z",
    sample: true,
  },
  {
    id: "hl-demo-2",
    articleId: DEMO_ARTICLE_ID,
    sectionId: "sec-reading-map",
    text: "each heading in the Reading Map lights up with an amber highlight dot so you can scan where your notes live before scrolling.",
    tags: ["reading-map", "ux"],
    note: "Amber dots make it obvious which sections I actually annotated.",
    createdAt: "2026-12-18T09:22:00.000Z",
    sample: true,
  },
  {
    id: "hl-demo-3",
    articleId: DEMO_ARTICLE_ID,
    sectionId: "sec-highlights",
    text: "When you reload or revisit the article weeks later, XIndex restores every mark from local browser storage.",
    tags: ["local-first"],
    note: "No account or cloud sync needed to keep marks on the page.",
    createdAt: "2026-12-18T09:28:00.000Z",
    sample: true,
  },
  {
    id: "hl-demo-4",
    articleId: "article_203899410002",
    sectionId: "sec-external",
    text: "Quiet utilities match the surface they live in and stay out of sight until needed.",
    tags: ["design"],
    note: "Applies directly to X's Default and Lights out themes.",
    createdAt: "2026-12-14T16:40:00.000Z",
    sample: true,
  },
];

export const sampleAnalyticsPreview = {
  account: "@xindex_demo",
  range: "Last 7 days (sample)",
  metrics: [
    { label: "Impressions", value: "48.2K", delta: "+14.2%" },
    { label: "Bookmarks", value: "412", delta: "+22.8%" },
    { label: "Engagement", value: "4.6%", delta: "+0.5 pt" },
    { label: "Profile visits", value: "1,180", delta: "+9.1%" },
  ],
  dailyBars: [
    { day: "Mon", impressions: 4800, pct: 46 },
    { day: "Tue", impressions: 6200, pct: 60 },
    { day: "Wed", impressions: 5400, pct: 52 },
    { day: "Thu", impressions: 8900, pct: 86 },
    { day: "Fri", impressions: 10300, pct: 100 },
    { day: "Sat", impressions: 6900, pct: 67 },
    { day: "Sun", impressions: 5700, pct: 55 },
  ],
};

function yamlQuote(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function buildObsidianMarkdown(
  bookmark: DemoBookmark,
  highlights: DemoHighlight[]
): string {
  const allTags = Array.from(
    new Set([
      ...bookmark.tags,
      ...highlights.flatMap((h) => h.tags),
    ])
  );
  const lines = [
    "---",
    `title: ${yamlQuote(bookmark.title)}`,
    `author: ${yamlQuote(bookmark.authorHandle)}`,
    `source: ${yamlQuote(bookmark.url)}`,
    `published: ${bookmark.publishedAt}`,
    `saved: ${bookmark.savedAt}`,
    `type: ${bookmark.type}`,
    `tags: [${allTags.map((t) => yamlQuote(t)).join(", ")}]`,
    `xtoc_id: ${bookmark.id}`,
    "---",
    "",
    `# ${bookmark.title}`,
    "",
    bookmark.summary,
  ];

  if (highlights.length > 0) {
    lines.push("", "## Highlights", "");
    for (const hl of highlights) {
      lines.push(`> ${hl.text}`);
      if (hl.note) {
        lines.push(`- Note: ${hl.note}`);
      }
      if (hl.tags.length > 0) {
        lines.push(`- Tags: ${hl.tags.map((t) => `#${t}`).join(" ")}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n").trimEnd() + "\n";
}

export function buildJsonExport(
  bookmarks: DemoBookmark[],
  highlights: DemoHighlight[]
) {
  const byArticle = new Map<string, DemoHighlight[]>();
  for (const hl of highlights) {
    const list = byArticle.get(hl.articleId) ?? [];
    list.push(hl);
    byArticle.set(hl.articleId, list);
  }
  return JSON.stringify(
    {
      version: 1,
      source: "twitter-toc-extension",
      exportedAt: new Date().toISOString(),
      articles: bookmarks
        .filter((b) => (byArticle.get(b.id)?.length ?? 0) > 0)
        .map((b) => ({
          id: b.id,
          title: b.title,
          url: b.url,
          author: b.authorHandle,
          excerpts: (byArticle.get(b.id) ?? []).map((h) => ({
            id: h.id,
            text: h.text,
            tags: h.tags,
            note: h.note,
            createdAt: h.createdAt,
          })),
        })),
    },
    null,
    2
  );
}
