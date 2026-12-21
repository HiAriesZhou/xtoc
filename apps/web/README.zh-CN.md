<h1 align="center">
  <img src="public/wordmark.svg" width="280" alt="XTOC"><br>
  Landing Page
</h1>

<p align="center">
  XTOC 的公开网站。XTOC 是一个面向 X/Twitter 长文的阅读目录与可在原文保留高亮的浏览器扩展。
</p>

<p align="center">
  <a href="README.md">English</a> · 中文
</p>

## 仓库定位

本仓库用于维护 XTOC 的公开 landing page 和公开文档。

- 扩展源码：<https://github.com/HiAriesZhou/xtoc>
- 网站源码：<https://github.com/HiAriesZhou/xtoc/tree/main/apps/web>
- Chrome Web Store：<https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb>

## 公开产品文案

XTOC 为 X/Twitter 长文提供文章内目录、可选的浮动目录，以及留在原文上的本地高亮。

公开文案应与已发布扩展能力保持一致：

- 识别 X/Twitter 长文中的标题结构。
- 目录显示在 X 右侧栏，Focus mode 下显示在正文旁边，也可以弹出为浮动目录。Popup 用来保存当前帖子，并打开 Library、Analytics 和 Settings，不列出标题。
- 选中文章文本后点击 `highlight`。高亮会留在原文上。
- 在 Library 的 Highlights 中查看已保存的高亮。
- 把当前帖子保存到 Bookmarks，或从 X 书签页导入。导入不会修改 X 上的书签。
- 可以选择在本地保存你自己的 X Analytics。这不是使用统计。
- 将全部或选中的高亮导出为 Markdown 或 JSON。
- 使用 `chrome.storage.local` 在本地保存高亮。
- 不会把已保存的高亮发送到外部服务器。

- 隐私政策： [xtoc.arieszhou.com/privacy](https://xtoc.arieszhou.com/privacy)

## 开发

```bash
npm run dev
npm run lint
npm run build
```

## 内容规范

- README 保持为入口页。
- 公开网站文案应与已发布的 XTOC 扩展能力一致。
- 未发布规划保留在私有文档中。
- 不把未发布集成描述为已上线产品功能。
