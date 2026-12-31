export type XtocExportFormat = 'markdown' | 'json';
export type XtocHighlightStyle = 'highlight' | 'underline' | 'comment';

export interface XtocArticle {
  id: string;
  url: string;
  canonicalUrl: string;
  title: string;
  authorName: string;
  authorHandle: string;
  publishedAt: string | null;
  platform: string;
  createdAt: string;
  updatedAt: string;
}

export interface XtocHighlight {
  id: string;
  articleId: string;
  text: string;
  contextBefore: string;
  contextAfter: string;
  pageUrl: string;
  root?: string;
  startOffset?: number | null;
  endOffset?: number | null;
  selectionLength: number;
  createdAt: string;
  updatedAt?: string;
  source: string;
  style?: XtocHighlightStyle;
  tags?: string[];
  note?: string;
}

/** Compatibility alias for the pre-highlights name. */
export type XtocClip = XtocHighlight;

/** Legacy unused settings shape; retained for compatibility with older storage data. */
export interface XtocSettings {
  contextLength: number;
  defaultExportFormat: XtocExportFormat;
}

export type XtocAnalyticsSyncMode = 'manual' | 'visit' | 'background';

export interface XtocAnalyticsPrefs {
  mode?: XtocAnalyticsSyncMode;
  autoSync: boolean;
  accountId?: string;
}

export interface XtocStorageShape {
  twitterTocArticles: Record<string, XtocArticle>;
  twitterTocExcerpts: Record<string, XtocHighlight>;
  /** Legacy unused key; retained for compatibility with older storage data. */
  twitterTocExcerptSettings?: XtocSettings;
  xtocLibraryItems: Record<string, XtocBookmark>;
  xtocAIPrefs: XtocAIPrefs;
  xtocBookmarkImports: Record<string, XtocBookmarkImport>;
  /** Legacy recovery copy of analytics data migrated to IndexedDB `xtoc-analytics`. */
  xtocAnalytics: XtocAnalyticsStore;
  xtocAnalyticsPrefs: XtocAnalyticsPrefs;
  xtocAnalyticsSync: XtocAnalyticsSyncStatus;
  /** Timestamp written after IndexedDB analytics mutations to invalidate open UI pages. */
  xtocAnalyticsRevision: number;
  xtocLibraryRoute: 'highlights' | 'bookmarks' | 'clips';
  xtocAnalyticsViewAccount: string;
  tocPanelPosition: { x: number; y: number };
  tocPanelVisible: boolean;
  xtocTocPrefs: XtocTocPrefs;
}

// Inline article contents display (src/library/toc-prefs.js). Panel UI state,
// written by the content script and the Settings page; never exported.
export interface XtocTocPrefs {
  autoShow: boolean; // show the contents module on articles (default true)
  collapsed: boolean; // module collapsed to its header (default false)
}

// Where a repeat bookmark import may stop, keyed by scope ("@handle/bookmarks",
// optionally "/<folderId>"). Never exported (see src/library/bookmark-import.js).
export interface XtocBookmarkImport {
  version: 1;
  startedAt: number;
  /** The 5 newest bookmark IDs of the last complete import. */
  head: string[];
  /** Up to 10000 imported bookmark IDs, newest first. */
  covered: string[];
}

// The API key itself is never stored here (see src/library/key-vault.js).
export interface XtocAIPrefs {
  provider: string;
  endpoint: string;
  model: string;
  remember: boolean;
}

export interface XtocJsonExportHighlight {
  id: string;
  text: string;
  contextBefore: string;
  contextAfter: string;
  pageUrl: string;
  root?: string;
  startOffset?: number | null;
  endOffset?: number | null;
  selectionLength: number;
  createdAt: string;
  updatedAt?: string;
  source: string;
  style?: XtocHighlightStyle;
  tags?: string[];
  note?: string;
}

export type XtocJsonExportClip = XtocJsonExportHighlight;

export interface XtocJsonExportArticle {
  id: string;
  url: string;
  canonicalUrl: string;
  title: string;
  authorName: string | null;
  authorHandle: string | null;
  publishedAt: string | null;
  platform: string;
  createdAt: string | null;
  updatedAt: string | null;
  excerpts: XtocJsonExportHighlight[];
}

export interface XtocJsonExportV1 {
  version: 1;
  source: 'twitter-toc-extension';
  exportedAt: string;
  articles: XtocJsonExportArticle[];
}

export interface XtocBookmark {
  id: string;
  kind: 'article' | 'post';
  markdown: string;
  fromXBookmarks: boolean;
  capturedAt: string;
  updatedAt: string;
  tags: string[];
  note: string;
  summary: string;
  summaryModel: string;
  /** Descending order key; imports follow X's bookmark order. */
  sortKey: number;
}

/** Metric totals; every field is optional because X may omit any of them. */
export type XtocAnalyticsMetrics = Partial<
  Record<
    | 'Impressions' | 'Engagements' | 'Likes' | 'Replies' | 'Reposts' | 'Bookmarks' | 'Shares'
    | 'ProfileVisits' | 'Follows' | 'Unfollows' | 'DetailExpands' | 'UrlClicks' | 'HashtagClicks'
    | 'PermalinkClicks' | 'Posts' | 'ReplyPosts' | 'Quotes' | 'VerifiedEngagements',
    number
  >
>;

export interface XtocAnalyticsPost {
  id: string;
  /** Epoch milliseconds. */
  createdAt: number;
  /** True when imported from a CSV export without time-of-day precision. */
  dayOnly?: boolean;
  text: string;
  kind: 'post' | 'reply' | 'community';
  replyTo: { tweetId: string; handle: string; userId: string } | null;
  hashtags: string[];
  links: number;
  media: string[];
  metrics: XtocAnalyticsMetrics;
  firstSeenAt: number;
  updatedAt: number;
  /** [capturedAt, impressions, engagements, follows, profileVisits]. */
  snapshots: [number, number | null, number | null, number | null, number | null][];
}

export type XtocAnalyticsRecordKind =
  | 'daily'
  | 'hourly'
  | 'heatmap'
  | 'posts'
  | 'inbound'
  | 'postDetails'
  | 'followers';

export interface XtocAnalyticsAccount {
  id: string;
  handle?: string;
  name?: string;
  avatar?: string;
  updatedAt: number;
  /** Per-kind record counts maintained in IndexedDB account metadata. */
  counts?: Partial<Record<XtocAnalyticsRecordKind, number>>;
  info?: { followers?: number; verifiedFollowers?: number; activeFollowers?: number; realtimeActive?: number; realtimeApproximate?: boolean; capturedAt: number };
  /** Follower count per UTC day when it was captured. */
  followers?: Record<string, { followers: number; verifiedFollowers?: number }>;
  /** Keyed by UTC day, YYYY-MM-DD. */
  daily?: Record<string, XtocAnalyticsMetrics>;
  /** Keyed by UTC hour, YYYY-MM-DDTHH. */
  hourly?: Record<string, XtocAnalyticsMetrics>;
  /** X's audience heatmap, keyed by UTC hour, YYYY-MM-DDTHH. */
  heatmap?: Record<string, XtocAnalyticsMetrics>;
  audience?: Record<'age' | 'gender' | 'device' | 'network' | 'country', Record<string, XtocAnalyticsMetrics>> & { capturedAt: number };
  posts?: Record<string, XtocAnalyticsPost>;
  /** Others' replies and mentions from the Mentions timeline, keyed by tweet ID; no text. */
  inbound?: Record<string, { id: string; handle: string; createdAt: number; kind: 'reply' | 'mention' }>;
  /** From a post's own X analytics page, keyed by post ID. */
  postDetails?: Record<string, { first48?: Record<string, XtocAnalyticsMetrics>; last48?: Record<string, XtocAnalyticsMetrics>; audience?: Record<string, Record<string, XtocAnalyticsMetrics>>; capturedAt: number }>;
}

/** IndexedDB `xtoc-analytics` account snapshot and legacy `xtocAnalytics` recovery shape. Never exported with highlights. */
export interface XtocAnalyticsStore {
  version: 1;
  accounts: Record<string, XtocAnalyticsAccount>;
}

export interface XtocAnalyticsSyncTask {
  id: string;
  kind: 'overview' | 'content' | 'audience' | 'mentions';
  from?: string;
  to?: string;
  url: string;
  expect: string;
  cadence?: 'recent' | 'daily' | 'weekly';
  refined?: boolean;
}

export interface XtocAnalyticsWindowCoverage {
  kind: 'overview' | 'content' | 'audience' | 'mentions';
  from: string | null;
  to: string | null;
  status: 'complete' | 'partial' | 'unavailable';
  checkedAt: number;
  receivedDays?: string[];
  missingDays?: string[];
  metricDays?: Record<string, number>;
  records?: number;
  truncated?: boolean;
  dropped?: Record<string, number> | null;
}

export interface XtocAnalyticsSyncAccountState {
  pending: XtocAnalyticsSyncTask[];
  windows: Record<string, XtocAnalyticsWindowCoverage>;
  failures: number;
  paused?: boolean;
  continue?: boolean;
  error?: string | null;
  errorKind?: string;
  nextAttemptAt?: number;
  historyStartedAt?: number;
  historyCheckedAt?: number;
  lastCaptureAt?: number;
  lastRecentAt?: number;
  lastDailyAt?: number;
  lastWeeklyAt?: number;
}

/** chrome.storage.local `xtocAnalyticsSync` (v2 resumable coordinator state). */
export interface XtocAnalyticsSyncStatus {
  version: 2;
  activeAccountId?: string;
  running: boolean;
  trigger?: 'manual' | 'visit' | 'resume' | 'background';
  lastAttemptAt?: string;
  lastSuccessAt?: string | null;
  ok?: boolean;
  error?: string | null;
  active?: { tabId: number; token: string; taskId: string; url: string } | null;
  budget?: { day: string; pages: number };
  accounts: Record<string, XtocAnalyticsSyncAccountState>;
}
