# Public landing and demo

## Sub-features

Landing navigation, interactive XIndex workbench (Reading Map, in-place highlights, Library drawer, Obsidian/JSON export preview, Default/Lights out toggle), documentation, privacy page, mobile/desktop layout and keyboard focus. Source: `apps/web/src/components/home-page.tsx`, `apps/web/src/components/xindex-workbench.tsx`, `apps/web/src/components/docs-view.tsx`, and `apps/web/src/app`.

## How to get to it (user POV)

Open the homepage, interact with the embedded workbench, navigate to `/article`, `/highlights`, `/docs`, and `/privacy`. The website demo is separate from the installed extension.

## Driving it with Playwright

After `npm ci`, `npm run lint`, and `npm run build` in `apps/web`, launch `npm run start -- --hostname 127.0.0.1 --port 3019` there and record the started process PID. Ready signal is Next.js `Ready` plus HTTP 200 at `http://127.0.0.1:3019/`. Use a separate Playwright browser context (the extension helper intentionally blocks non-fixture network). At 1440×900 and 390×900, verify the homepage hero, interactive workbench controls (Reading Map jump, highlight creation/note editing, Library drawer, Default/Lights out toggle), and keyboard focus order. Navigate local links to `/article`, `/highlights`, `/docs`, and `/privacy`; assert destination URL, visible headings, and no horizontal overflow. Capture each action/result and console errors in the external evidence directory. Review semantics, contrast and focus visually too.

## Gotchas

Do not follow store links to install or change listings. The demo's highlights and bookmarks do not prove extension storage or messaging. Responsive screenshots alone do not prove keyboard operation. Stop only the server/browser processes you started (prefer an owned child-process handle and graceful termination); never kill by process name, and never delete screenshots. Website browser checks are not included in `verify.cjs run`.
