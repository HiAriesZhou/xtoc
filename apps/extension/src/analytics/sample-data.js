// Synthetic, read-only sample account for previewing Analytics without X Premium.
// Lives strictly in memory; never written to IndexedDB or chrome.storage.

const DAY_MS = 86400000;
const HOUR_MS = 3600000;
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
const hourKey = (ms) => new Date(ms).toISOString().slice(0, 13);

const SAMPLE_POSTS = [
  {
    offsetDays: 2,
    hour: 14,
    kind: 'post',
    text: 'Long-form reading notes: why local-first bookmark archives beat cloud read-it-later queues over 5 years.',
    impressions: 18400,
    engagements: 1120,
    follows: 42,
    visits: 310,
    media: ['photo'],
    links: 0
  },
  {
    offsetDays: 4,
    hour: 16,
    kind: 'post',
    text: 'Three small habits that make technical X articles easier to synthesize into Obsidian notes without losing context.',
    impressions: 11200,
    engagements: 690,
    follows: 24,
    visits: 185,
    media: [],
    links: 0
  },
  {
    offsetDays: 6,
    hour: 13,
    kind: 'reply',
    replyTo: { handle: 'design_notes' },
    text: 'Consistent inline headings help way more than a floating overlay when skimming 4,000-word essays.',
    impressions: 3900,
    engagements: 210,
    follows: 11,
    visits: 84,
    media: [],
    links: 0
  },
  {
    offsetDays: 9,
    hour: 15,
    kind: 'post',
    text: 'Walkthrough of our zero-telemetry local storage architecture: IndexedDB for history, session storage for API keys.',
    impressions: 9400,
    engagements: 540,
    follows: 19,
    visits: 150,
    media: ['photo'],
    links: 1
  },
  {
    offsetDays: 12,
    hour: 17,
    kind: 'reply',
    replyTo: { handle: 'pkm_weekly' },
    text: 'Keeping YAML frontmatter consistent across bookmarks, highlights, and digests makes Dataview queries trivial.',
    impressions: 2850,
    engagements: 165,
    follows: 7,
    visits: 62,
    media: [],
    links: 0
  },
  {
    offsetDays: 15,
    hour: 14,
    kind: 'post',
    text: 'Why reading velocity drops when you switch tabs to copy quotes, and how in-page highlights fix it.',
    impressions: 7600,
    engagements: 430,
    follows: 15,
    visits: 122,
    media: [],
    links: 0
  },
  {
    offsetDays: 19,
    hour: 16,
    kind: 'reply',
    replyTo: { handle: 'design_notes' },
    text: 'Agree: subtle highlight dots next to section headings tell you where your attention went.',
    impressions: 2400,
    engagements: 132,
    follows: 6,
    visits: 49,
    media: [],
    links: 0
  },
  {
    offsetDays: 23,
    hour: 15,
    kind: 'post',
    text: 'Notes on shipping Manifest V3 extensions with zero runtime frameworks and deterministic unit tests.',
    impressions: 6800,
    engagements: 380,
    follows: 12,
    visits: 108,
    media: [],
    links: 1
  },
  {
    offsetDays: 27,
    hour: 13,
    kind: 'post',
    text: 'Comparing 7-day vs 28-day baselines when measuring post longevity on X.',
    impressions: 5900,
    engagements: 315,
    follows: 10,
    visits: 94,
    media: ['photo'],
    links: 0
  },
  {
    offsetDays: 33,
    hour: 15,
    kind: 'post',
    text: 'How I organize weekly reading digests into permanent vault notes.',
    impressions: 6100,
    engagements: 330,
    follows: 11,
    visits: 96,
    media: [],
    links: 0
  },
  {
    offsetDays: 40,
    hour: 14,
    kind: 'post',
    text: 'Small UI detail: reserving drawer width prevents list reflow when inspecting bookmarks.',
    impressions: 5400,
    engagements: 295,
    follows: 9,
    visits: 88,
    media: [],
    links: 0
  },
  {
    offsetDays: 47,
    hour: 16,
    kind: 'post',
    text: 'Local-first privacy checklist for browser extensions that read X pages.',
    impressions: 6300,
    engagements: 360,
    follows: 13,
    visits: 102,
    media: [],
    links: 0
  }
];

export function createSampleAnalyticsAccount(now = Date.now()) {
  const anchorDay = Date.parse(`${dayKey(now)}T00:00:00Z`);
  const daily = {};
  const hourly = {};

  for (let offset = 1; offset <= 56; offset++) {
    const ms = anchorDay - offset * DAY_MS;
    const key = dayKey(ms);
    const wave = Math.sin(offset * 0.45) * 0.22 + (offset <= 28 ? 0.14 : -0.06);
    const impressions = Math.round(2800 * (1 + wave) + (offset % 7 === 2 ? 1400 : 0));
    const engagements = Math.round(impressions * (0.052 + (offset % 5) * 0.004));
    const visits = Math.round(impressions * 0.017);
    const follows = Math.max(2, Math.round(visits * 0.14));
    const unfollows = Math.max(1, Math.round(follows * 0.25));
    daily[key] = {
      Impressions: impressions,
      Engagements: engagements,
      ProfileVisits: visits,
      Follows: follows,
      Unfollows: unfollows,
      Likes: Math.round(engagements * 0.55),
      Replies: Math.round(engagements * 0.12),
      Reposts: Math.round(engagements * 0.11),
      Bookmarks: Math.round(engagements * 0.18)
    };
    if (offset <= 28) {
      for (const h of [13, 14, 15, 16, 17, 19]) {
        const hMs = ms + h * HOUR_MS;
        const factor = h === 14 || h === 15 ? 0.24 : h === 16 ? 0.19 : 0.11;
        hourly[hourKey(hMs)] = {
          Impressions: Math.round(impressions * factor),
          Engagements: Math.round(engagements * factor)
        };
      }
    }
  }

  const posts = {};
  SAMPLE_POSTS.forEach((item, index) => {
    const id = `sample_${index + 1}`;
    const createdAt = anchorDay - item.offsetDays * DAY_MS + item.hour * HOUR_MS;
    posts[id] = {
      id,
      createdAt,
      text: item.text,
      kind: item.kind,
      replyTo: item.replyTo || null,
      hashtags: [],
      links: item.links,
      media: item.media,
      metrics: {
        Impressions: item.impressions,
        Engagements: item.engagements,
        Follows: item.follows,
        ProfileVisits: item.visits,
        Likes: Math.round(item.engagements * 0.56),
        Replies: Math.round(item.engagements * 0.11),
        Reposts: Math.round(item.engagements * 0.1),
        Bookmarks: Math.round(item.engagements * 0.19)
      },
      snapshots: [
        [createdAt + 2 * HOUR_MS, Math.round(item.impressions * 0.28)],
        [createdAt + 12 * HOUR_MS, Math.round(item.impressions * 0.64)],
        [createdAt + 48 * HOUR_MS, Math.round(item.impressions * 0.92)],
        [createdAt + 72 * HOUR_MS, item.impressions]
      ]
    };
  });

  const inbound = {
    in_1: { id: 'in_1', createdAt: anchorDay - 2 * DAY_MS + 15 * HOUR_MS, handle: 'design_notes', kind: 'reply' },
    in_2: { id: 'in_2', createdAt: anchorDay - 5 * DAY_MS + 17 * HOUR_MS, handle: 'design_notes', kind: 'mention' },
    in_3: { id: 'in_3', createdAt: anchorDay - 10 * DAY_MS + 14 * HOUR_MS, handle: 'pkm_weekly', kind: 'reply' },
    in_4: { id: 'in_4', createdAt: anchorDay - 14 * DAY_MS + 16 * HOUR_MS, handle: 'reader_ops', kind: 'reply' }
  };

  return {
    id: 'sample',
    handle: 'sample_reader',
    sample: true,
    info: { followers: 18420, verifiedFollowers: 3120, realtimeActive: 640 },
    daily,
    hourly,
    posts,
    inbound,
    audience: {
      network: {
        inNetwork: { Impressions: 28400 },
        outNetwork: { Impressions: 44600 }
      },
      country: {
        US: { Impressions: 30600 },
        GB: { Impressions: 10200 },
        JP: { Impressions: 8100 },
        DE: { Impressions: 5900 },
        CA: { Impressions: 5100 },
        SG: { Impressions: 3400 }
      },
      age: {
        Age18To24: { Impressions: 9200 },
        Age25To34: { Impressions: 29800 },
        Age35To44: { Impressions: 21400 },
        Age45To54: { Impressions: 8600 },
        Over55: { Impressions: 4000 }
      },
      gender: {
        Male: { Impressions: 47200 },
        Female: { Impressions: 25800 }
      },
      device: {
        3033300: { Impressions: 39400 },
        129032: { Impressions: 24800 },
        258901: { Impressions: 8800 }
      }
    }
  };
}
