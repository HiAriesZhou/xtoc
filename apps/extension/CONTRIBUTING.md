# Contributing

Thanks for your interest in XIndex (formerly XTOC).

## Before You Start

- Keep the extension focused on X/Twitter long-form reading: inline Reading Map navigation, persistent in-place highlights, local bookmarks, Obsidian/JSON export, and opt-in local X Analytics.
- Keep the popup focused on quick entries (Library, Analytics, Settings), saving or importing from the current page, recent saves, and a compact summary.
- Put full management flows in the independent Library, Analytics, and Settings pages.
- Avoid adding network services or remote storage unless the behavior is explicit and user-controlled.

## Development

Run these commands and DashBye from `apps/extension/` in the repository.

```bash
npm install
npm test
npm run dev
npm run build
```

Load `dist/chromium` from `chrome://extensions/` with Developer mode enabled.

## Pull Requests

- Keep changes scoped and easy to review.
- Include user-facing behavior in the PR description.
- Test the affected browser extension flow manually.
- Do not commit private project notes or local Obsidian files.

## 贡献说明

欢迎为 XIndex（原 XTOC）提交改进。

- 保持项目聚焦在 X/Twitter 长文阅读：文章内阅读地图、原地持久高亮、本地书签、Obsidian/JSON 导出，以及可选的本地 X Analytics。
- 弹窗（Popup）保持轻量，只放快捷入口、当前页保存/导入、最近保存和简要摘要。
- 完整管理、导出、分析和设置功能放在独立的 Library、Analytics 和 Settings 页面。
- 不要提交私有项目笔记或本地 Obsidian 文件。
