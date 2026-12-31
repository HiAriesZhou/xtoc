# XTOC Agent Rules

## Repository role

- This is the public monorepo for the XTOC browser extension and website at `github.com/HiAriesZhou/xtoc` (renamed from `x-toc`; the old URL redirects, and the profile release-notification payload keeps `x-toc`). This repository carries no portfolio-specific files.
- XTOC provides local-first X/Twitter reading tools (a long-form article table of contents, persistent in-place highlights, and bookmarks) and opt-in analytics for the user's own X account, read from X's own analytics pages.
- Keep this repository small, implementation-led, and safe for users, contributors, extension reviewers, and the public.
- This is not the product-planning home for XTOC and is not the source repository for Bookmark Assistant, Bookmark Assistant Pro, or LiteContext.

## App boundaries

- `apps/extension/` contains the extension implementation and is the source of truth for extension behavior. Unless explicitly qualified, extension paths and commands below are relative to this directory. Run DashBye here too; its configuration and artifact paths remain app-relative.
- `apps/web/` contains public pages, website assets, and website maintenance. Run `npm ci`, `npm run lint`, and `npm run build` here. Website copy must describe only released extension capabilities, with narrow, verifiable privacy claims. Validate user-facing page changes at mobile and desktop sizes, including navigation, keyboard focus, semantics, contrast, and overflow.
- Each app retains its own package and lockfile; there is no root npm workspace. Root READMEs, LICENSE, AGENTS.md, CLAUDE.md, and workflows apply to the repository. The extension also carries LICENSE for its standalone source archive.
- Keep both apps free of private planning, business strategy, competitor research, internal operations, and unreleased claims. Use the Obsidian routing below; never use repository files as a fallback.

## Source-of-truth routing

1. Treat the current code and configuration as the source of truth for shipped behavior: `src/`, `src/manifest.json`, `extension.config.js`, `package.json`, and tests.
2. Use repository documentation only when it is necessary to maintain, build, test, or use the current code; fully suitable for public release; and limited to implemented behavior.
3. Keep `README.md` and `README.zh-CN.md` as entry points, not product requirements or roadmaps. Do not create `docs/` by default. If a public implementation document is genuinely required, put product-facing current behavior in `docs/product`, architecture in `docs/architecture`, feature contracts in `docs/specs`, and stable decisions in `docs/decisions`.
4. Route original design, planning, roadmaps, business strategy, competitive analysis, unreleased capabilities, Prompt/Agent process, private infrastructure, and personal workflow material to the Obsidian vault, never Git:
   - private material: `02-Projects/X-TOC/private-docs/`
   - public-candidate drafts awaiting approval: `02-Projects/X-TOC/repo-docs/docs/`
5. Use the `obsidian` CLI to read or write the vault. If it is unavailable, report that and stop the documentation-routing work; do not substitute a repository document.
6. Never copy private Vault content into Git merely because it already exists as a draft. Reduce an approved public draft to the minimum current implementation contract before adding it.

## Before changing files

- Read these rules, check `git status`, and preserve all user changes. Do not overwrite or reformat unrelated work.
- Identify whether the request concerns XTOC code, public maintenance documentation, or private/product material, then route it accordingly.
- Audit the relevant README, package scripts, manifest/build configuration, tests, and implementation before describing behavior.
- Do not push, publish, deploy, create a release, or update a browser-store listing unless the user explicitly requests that action. Local commits follow the commit rule below.
- An authorization level the user grants at the start of a task is that explicit request for every action inside it. Levels: implement only; up to a pull request; up to merge, tag and GitHub Release; up to a browser-store draft. Short replies later ("ok", "go", "提交") never extend the level; an action beyond it needs its own request naming that action. Submitting a store version for review stays with the user unless they delegate it explicitly.
- Commit each completed logical change as soon as its checks pass, without a separate request: one feature, one fix, one refactor, one docs update, or one version or release-metadata bump per commit, with a `<type>: <description>` message. Never bundle unrelated changes; split a change that mixes them before committing. These commits stay on the task's own feature branch or worktree, never on `main` or in another thread's working tree. Pushing and everything after it follow the authorization level.
- Merge a pull request with rebase and merge when it holds more than one logical commit, so each lands on `main` on its own; squash only a pull request that is a single logical change.

## Commands

Use the repository's npm scripts; do not invent undocumented tool entry points.

```bash
npm install
npm run dev
npm run start
npm test
npm run build
npm run build:dev
npm run build:zip
```

- `npm test` runs the Node test suite under `test/`.
- There is currently no lint script. Do not report lint as passed and do not run `npm run lint`. Add lint tooling only when that is part of the requested implementation work.
- `npm run build` bundles background/content scripts and runs `tooling/build-pages.mjs` to emit the separate Library, Analytics, Settings and popup native ES-module pages. Legacy `options/index.html` hashes redirect to their module. Verify every emitted page and its relative imports.
- `npm run build` creates the Chrome Manifest V3 build in `dist/chromium`. `dist/` and generated ZIP files are build artifacts and must stay untracked.
- `build:dev` runs `build`, then writes a local-only debug copy to the repository-root `dist/chromium-dev` (a fixed path: Chrome derives the unpacked extension ID and its storage from it) with the name `XTOC (Development)` and the icons from `tooling/dev-icons/`. Use it for local Chrome load-unpacked debugging only; never package, upload, or submit it. Regenerate dev icons with `node tooling/generate-dev-icons.mjs` after changing `src/icons/`; a test fails when they are stale.
- Extension.js 3.7 adds a bridge script for each `world: MAIN` content script but never emits it; `public/content_scripts/content-2.js` is the placeholder at that path (`test/main-world-bridge.test.js`), and `build:zip` refuses a manifest that names a missing file. Adding or reordering content scripts changes the expected path.
- `build:zip` builds Chrome and writes `release/xtoc-chrome-v<version>.zip` for store upload. It verifies archive integrity, the release version and Manifest V3, and refuses development branding or dev-only files. Packaging does not authorize uploading.

## Release package cleanup

- After successfully publishing a new version, clean up older XTOC release ZIPs automatically so `release/` retains only the current version's packages (and older root-level `v<version>.zip` files from before `release/` existed can be removed the same way). Do not wait for a separate cleanup request.
- Before cleanup, verify the retained ZIPs exist, pass an archive integrity check, and contain a manifest with the intended release version. A version bump or build alone does not trigger post-release cleanup.
- Remove only confirmed older XTOC release packages; preserve unrelated archives, dependencies, and user changes. Prefer recoverable removal and report the removed versions and recovery location.
- Release ZIPs remain ignored build artifacts. Do not commit or force-add them, and do not delete historical Git tags, GitHub Releases, or remote release assets as part of local cleanup.

## Browser boundaries and manual validation

- Chrome is the only maintained browser and store target. Load `dist/chromium` from `chrome://extensions/`. Do not add other browser builds, compatibility branches, store targets or runtime verification requirements.
- The implementation uses the `chrome.*` extension namespace and a plain Manifest V3 manifest. When changing manifest permissions, background behavior, popup opening, storage, messaging or downloads, verify the affected flow in Chrome.
- Host access and content-script behavior are limited to `https://x.com/*` and `https://twitter.com/*`. The one exception is the optional `https://*/*` host permission, requested at runtime only for the AI provider origin the user configures in Settings; never use it for content scripts, page access or any other request. Do not broaden host access further without a concrete implemented requirement and privacy review.
- The MAIN-world script `src/content/x-data-tap.js` only copies responses of the GraphQL operations named in `src/analytics/operations.js`: X Analytics operations, accepted only from `/i/account_analytics` pages, and the notifications timeline, accepted only from `/notifications/mentions` and stored as author handle, time and reply/mention kind (no text). On analytics and notifications pages it may also report the names, HTTP status and content type of other GraphQL operations it sees, for development diagnostics, never their bodies. It must never send, modify or replay requests, read cookies or tokens, or capture other operations. Analytics sync opens X's own analytics pages in an inactive tab; it runs after a manual Sync or explicit opt-in to daily-on-visit or six-hour background updates. Preserve legacy daily-on-visit consent; never upgrade it to timed updates automatically. `analytics-sync.js` persists account-scoped windows and coverage, uses `chrome.alarms` for continuations, limits each batch to eight pages or two minutes, and closes only its session-owned tab. `content/analytics-window.js` operates X’s native date controls only in that owned tab. The tap may copy request start time and date-bound variables to verify a response window, never other request fields or credentials.
- For browser-facing changes, inspect extension/background and page console errors, then manually verify the affected flow on a real X/Twitter long-form article: popup TOC, heading navigation, floating panel visibility/position, selection save, Options management, local persistence after reload, deletion, and Markdown/JSON export as applicable.

## Local data and privacy

- Highlights, article metadata, settings, and floating-panel state belong in `chrome.storage.local`. Current persistent keys include `twitterTocArticles`, `twitterTocExcerpts`, `twitterTocExcerptSettings`, `tocPanelPosition`, `tocPanelVisible` (floating panel), `xtocTocPrefs` (inline contents shown on articles and collapsed state; never exported, `src/library/toc-prefs.js`), `xtocLibraryItems` (bookmarks), `xtocAIPrefs` (AI provider, base URL, model and remember flag; never the key), and `xtocBookmarkImports` (bookmark import boundaries per X account and list: the account handle, start time and up to 10000 recent bookmark IDs; never exported, `src/library/bookmark-import.js`); the extension-origin IndexedDB `xtoc-analytics` (the user's own X Analytics per account: daily and hourly metrics, per-post metrics with growth snapshots and post text, audience breakdowns, per-post details captured from a post's X analytics page, and the handles and times of others' replies and mentions; never exported with highlights or in the Markdown digest, `src/analytics-db.js` and `src/analytics/store.js`). The legacy `xtocAnalytics` key remains a recovery copy after a transactional, count-verified migration; explicit deletion removes both copies. `xtocAnalyticsPrefs` (manual, visit or background mode and bound account), `xtocAnalyticsSync` (persistent queue, coverage and retry status), and `xtocAnalyticsRevision` (UI invalidation) remain in `chrome.storage.local`. History has no silent record-count eviction; failures must retain the previous records and unfinished checkpoint. The AI key lives in `chrome.storage.session`, or, only when the user enables "Remember on this device", AES-GCM-encrypted in the extension-origin IndexedDB `xtoc-vault` (`src/library/key-vault.js`). Never move it to `chrome.storage.local`/`sync`, which content scripts can read, and never include it in exports.
- Preserve existing keys and tolerate older highlights with missing optional fields. Storage migrations must be explicit, backward-compatible, tested, and loss-resistant.
- Current exports are local, user-triggered downloads. They can contain selected text, surrounding context, article URLs, author metadata, tags, and notes; treat all of it as user-private data.
- Do not add telemetry, remote storage, background sync, uploads, external endpoints, or new host permissions unless the user explicitly requests an implemented feature and the behavior is disclosed, opt-in where appropriate, and reviewed for least privilege.
- Never place secrets, tokens, webhook secrets, real credentials, private endpoints, or internal service details in code, fixtures, docs, screenshots, or examples.

## Public-content safety and product scope

- Describe only behavior verified in the current implementation. Types, drafts, mocks, and plans are not proof that a feature ships.
- Do not publish private strategy, unpublished roadmaps, competitive analysis, internal sequencing, speculative integrations, or unreleased capability claims.
- Keep XTOC focused on X/Twitter: reading tools (navigation, highlights, bookmarks) and insights into the user's own X account from data the user provides or loads. The table of contents is one reading tool, not the product's boundary.
- Compute insights locally and deterministically, with tests. AI may only interpret computed results, opt-in and after user confirmation; it never produces the numbers.

## UI conventions

State the conventions a UI change applies before implementing it, and show screenshots of the changed states (Default and Lights out) for review.

- Stable geometry: no width changes on collapse, no list jumps, no controls that move after input. List rows keep a fixed height: one line per item, overflow ends with an ellipsis and the full text goes in `title`; active or bold states never reflow.
- Native to X inside X pages: match X's module style (1px border, 16px radius, no shadow), take the theme (Default or Lights out), font and accent color from the page rather than the system, and show no brand chrome.
- Quiet by default: muted text, only the current item highlighted, no large empty panels. Never cover article content; when there is no room, do not show.
- One header and state model for expanded and collapsed states, not parallel variants.
- Small anchored editors for small metadata (tags, notes); inputs do not move as content is added.
- Optically balanced icons; unfamiliar icons get short labels. Restrained motion that respects `prefers-reduced-motion`.
- Copy: concise and polite; English for X and store material; describe only shipped behavior.
- Store and marketing images: show the product's value at thumbnail size, use mock data only, and share one maintained source with the website.

## Export compatibility

- The current JSON export contract is version `1`, source `twitter-toc-extension`, with `articles[].excerpts` (`src/options/export-utils.js`). Markdown export is Obsidian-style notes in a ZIP (`src/library/obsidian.js`), one note per article or bookmark. Both support all or selected items.
- Preserve the article-to-highlight relationship, existing field meanings, filename behavior, and compatibility with older highlights. Prefer optional additive fields; use a new export version and migration notes for breaking changes.
- Update tests whenever storage serialization, selection filtering, Markdown rendering, JSON fields, or export versioning changes.

## Development version policy

- Before preparing a development/debug build containing extension changes, automatically ensure its version is newer than the latest confirmed official release; do not wait for a separate bump-version request.
- Determine the official baseline from the latest published, non-prerelease GitHub Release and any explicitly confirmed browser-store release. Do not infer a published release from working-tree version fields or an unpublished tag. If the baseline cannot be verified, report that limitation rather than guessing.
- Use Apple-style calendar versioning `YY.M.N`: two-digit year (`YY`), unpadded month (`1`–`12`, no leading zero, required by both Chrome Manifest V3 and npm SemVer), and 1-based monthly release sequence (`N`, starting at `1`). If the latest confirmed official release shares the current `YY.M`, increment `N` by 1 (for example `26.12.1` becomes `26.12.2`); otherwise start the new month at `YY.M.1` (for example `0.14.0` becomes `26.12.1`, and `26.12.2` becomes `27.1.1` in January 2027), unless the user specifies a different version. Starting a separate feature branch is a new version boundary even when its base already contains an unreleased bump; repeated edits and builds within that feature branch do not require further increments. Documentation-only changes do not trigger a bump.
- Keep `package.json`, `src/manifest.json`, `package-lock.json`'s root version, and version badges consistent, and verify generated manifests after building. `package-lock.json` is tracked so Extension.js resolves the same way for every build; update it with `npm install`, never by hand. Do not force-add build artifacts.
- A development bump does not authorize commit, push, deployment, tag creation, store submission, or publication. Never move an existing release tag. Do not mark a development build as published merely because its version increased.

## GitHub Release contract

Before creating a GitHub Release:

1. Commit the release version (`package.json`, `src/manifest.json`, `package-lock.json`, README badges) and any changed store assets before creating the release tag.
2. Create the tag from that exact commit, and verify the tagged manifest version with `git show <tag>:apps/extension/src/manifest.json`.
3. Do not publish a release when this verification fails.

## Post-merge release status

- After merging any PR that carries or corresponds to a release version, immediately check and report whether the matching Git tag and formal GitHub Release exist, and which commit they reference.
- Treat browser-store publication, PR merge, Git tag creation, and GitHub Release publication as separate states. Do not report the release workflow as complete while any required state is missing.
- If a matching tag or formal GitHub Release is missing, call out the gap in the same completion report. Create it only when the user has explicitly authorized release publication, then run the GitHub Release contract checks above.

## Release-readiness checks

Before reporting a release-ready change:

1. Review `git diff` and `git status`; confirm generated artifacts and unrelated user changes are not included.
2. Run `npm test` and the Chrome build. State any skipped command and why.
3. Perform the relevant manual browser flows above. A build-only check is insufficient for runtime changes.
4. Confirm version references agree across `package.json`, `src/manifest.json`, README badges, and intended release metadata when a version change is requested.
5. Recheck permissions, local-data behavior, export compatibility, and absence of private material, credentials, internal services, or unimplemented claims.
6. Do not publish or deploy as part of validation.

## Completion report

Every completed task must report:

- **Files changed:** paths and concise purpose, including any Obsidian note changed separately from Git files.
- **Validation:** tests, builds, and manual browser checks run; include skips or failures.
- **Public/private review:** why repository content is safe to publish and what was routed to or retained in Obsidian.
- **Follow-up tasks:** only concrete remaining work; say “none” when complete.
