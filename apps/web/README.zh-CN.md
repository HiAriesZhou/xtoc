<h1 align="center">
  <img src="public/wordmark.svg" width="240" alt="XIndex"><br>
  Landing Page
</h1>

<p align="center">
  XIndex（原 XTOC）的公开网站。XIndex 是一款面向 X/Twitter 长文的 Chrome 扩展，提供文章内 Reading Map 目录、原文持久高亮、本地书签库和 Obsidian Markdown 导出。
</p>

<p align="center">
  <a href="README.md">English</a> · 中文
</p>

## 仓库定位

本目录用于维护 XIndex 的公开官网、交互式演示工作台和公开文档。

- 扩展源码：<https://github.com/HiAriesZhou/xtoc>
- 网站源码：<https://github.com/HiAriesZhou/xtoc/tree/main/apps/web>
- Chrome Web Store：<https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb>

## 公开产品文案

XIndex 为 X/Twitter 长文提供文章内 Reading Map 目录（含章节高亮圆点）、原文持久高亮与锚定弹层、统一本地书签库，以及 Obsidian Markdown 或 JSON 导出。

公开文案应与已发布扩展能力保持一致：

- 识别 X/Twitter 长文中的标题结构，在 X 右侧栏、Focus mode 侧边或弹出式浮动面板中展示 Reading Map 目录。
- 选中文章文本后点击 `Highlight`，高亮会留在原文上并在刷新后自动恢复；点击原文高亮可打开弹层编辑备注、跳到 Library 或移除。
- 把当前帖子或文章保存到 Bookmarks，或从 X 书签页导入且不修改你在 X 上的书签。
- 在统一 Library 详情抽屉中同时查看文章正文与关联高亮，并支持一键跳回原文对应高亮位置。
- 支持单篇文章导出为含统一 YAML frontmatter 的 Obsidian Markdown（`.md`），或批量导出为 Markdown ZIP / JSON v1。
- 面向 X Premium 的本地 Analytics 为可选次级模块，默认渐进隐藏，仅在用户主动同步后存于本地 IndexedDB，绝非使用统计。
- 可选 BYOK AI 建议默认关闭，仅在启用时为所配置服务商域名申请运行时权限。
- 高亮与书签保存在本地 `chrome.storage.local`，不上传到开发者服务器。
- 隐私政策：[xtoc.arieszhou.com/privacy](https://xtoc.arieszhou.com/privacy)

## 开发

```bash
npm run dev
npm run lint
npm run build
```

## 内容规范

- README 保持为入口页。
- 公开网站文案应与已发布的 XIndex 扩展能力一致。
- 未发布规划保留在私有文档中。
- 不把未发布集成描述为已上线产品功能。
