<h1 align="center">
  <img src="apps/extension/assets/brand/wordmark.svg" width="280" alt="XTOC">
</h1>

<p align="center">
  <strong>深读 X 长文，留住重要内容。</strong><br>
  面向 X/Twitter 长文的本地优先 Chrome 扩展：文章内 Reading Map 目录、原地高亮、本地书签库与 Obsidian Markdown 导出。
</p>

<p align="center">
  <a href="README.md">English</a> · 中文
</p>

<p align="center">
  <a href="https://github.com/HiAriesZhou/xtoc/releases"><img src="https://img.shields.io/badge/version-26.12.1-blue" alt="Version 26.12.1"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License"></a>
  <a href="https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb"><img src="https://img.shields.io/chrome-web-store/size/nbdgpckkcfkomnmdefinikjijgljgjfp" alt="Chrome Web Store"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb"><img src="https://img.shields.io/badge/Chrome-Install-4285F4?logo=googlechrome&logoColor=white" alt="安装 Chrome 版本"></a>
</p>

**Star 不会修复 Bug，但会让修 Bug 的人开心。**

XTOC 是一款面向 X/Twitter 长文的本地优先 Chrome 扩展，帮你用带高亮标记的 Reading Map 目录浏览长文、在原文中直接高亮并做批注、在统一本地资料库整理书签与高亮，并导出为 Obsidian Markdown 或 JSON。

## 视频演示

https://github.com/user-attachments/assets/b107995f-3b2a-4432-9530-48a93c886aa3

这段约 40 秒的录像是较早的 XTOC 版本：打开目录、在章节之间跳转、保存一段文字，然后加标签并导出。当前版本的原文高亮、章节高亮标记、页内批注弹层和文章详情整合视图见下文。

[体验交互演示](https://xtoc.arieszhou.com/)

## 使用方式

1. **用阅读地图浏览文章。** 打开长文后，目录直接出现在 X 右侧栏的推荐模块上方，阅读时始终可见；Focus mode 下显示在正文旁边。包含高亮的章节会在目录项旁显示琥珀色圆点（多条高亮时显示数量）。
2. **原地高亮、划线与批注。** 选中文字后，通过浮动胶囊工具栏一键高亮、划线或写批注（Comment）。XTOC 会在原文中保留标记，并在本地保存原文、所属文章、可识别到的作者、时间和前后文。点击页面上已标记的段落可快速切换/移除样式或打开批注；带批注的段落末尾会显示内联批注图标，点击即可阅读、编辑、删除或跳到 Library 查看；再次打开文章时自动恢复。
3. **整理、回跳并导出。** 在 Library 中打开任意已保存文章即可同时查看正文、标签、笔记与该文关联的全部高亮，支持从高亮一键回跳到 X 原文对应段落，并可导出单篇 `.md` 或完整 Obsidian 风格 Markdown ZIP / JSON v1。

## 功能

- **文章导航与阅读地图**：识别 X.com 和 Twitter.com 长文的标题。有两个及以上章节的长文会显示一个低调的目录模块，跟随 X 的 Default 或 Lights out 主题和强调色，高亮当前章节，在含高亮的章节旁显示琥珀色标记，并可折叠为一行。通过它的菜单可以弹出为可拖动、会记住位置的浮动目录，或在长文中隐藏（可在 **Settings** 中重新开启）。窗口较窄、X 不显示右侧栏时不显示目录模块，可改用浮动目录。
- **原地高亮、划线、批注与原文回跳**：选中文字后通过紧凑浮动胶囊一键高亮、划线或写批注（Comment），并在本地记录所属文章、可识别到的作者、时间和前后文；再次打开文章时自动恢复。点击已标记段落会重新打开胶囊，可快速切换或取消样式（取消含批注的高亮/划线会保留批注并降级为低调虚线标记）或打开批注；带批注的段落末尾显示内联批注图标，点击打开紧凑批注卡片，可阅读、编辑、删除或在 Library 中打开。在 Library 的高亮详情中点击文章链接，或在书签的关联高亮中点击 **Jump**，可直接跳回原文并滚动到该段落。
- **书签与统一文章详情**：在 Popup 点击 **Save to Bookmarks** 保存当前文章或帖子，或从 X 书签页导入。在 Library 点击任意已保存条目即可查看正文、标签、笔记以及该文关联的全部高亮，并支持单篇导出 Markdown。导入只读取已加载的预览，不会修改你的 X 书签。
  再次导入时，可在同一账号、同一列表的上次导入位置停止；在导入菜单中选择 **Scan all bookmarks** 可检查更早的书签。首次导入、无法识别列表或导入记录失效时会完整扫描；页面加载失败时仍可能需要重试。在书签页打开 XTOC 弹窗，也能使用同样的导入按钮并查看进度，关闭导入条后仍可从这里重新开始。导入时请保持该标签页可见；标签页在后台时导入会暂停等待。
- **可选的本地数据分析（面向 X Premium）**：默认不打扰阅读体验，在同步前先展示清晰说明并支持用本地示例数据预览；当你主动同步自己的 X Analytics 后，可查看本期概要、曝光与互动趋势、新增关注与取关、独立的账号活动指标、内容表现中位数和最高单帖占比、你的帖子和受众最活跃的时段、哪些形式效果更好、回复哪些账号最有回报、已捕获的双向互动和受众构成。页面分为概览、内容、互动和受众。日期范围使用完整 UTC 日；数据不完整时不做周期比较，缺失指标不当作零。帖子显示已捕获的累计表现；相对分数需要至少五条同类型历史帖子在发布后 48–50 小时的记录。
  点击 **Sync from X** 后，XTOC 会在同一浏览器（你已登录 X）的后台标签页打开 X Analytics，由 X 自己加载数据，再以同样方式读取你的 Mentions 时间线；XTOC 保留这些响应的副本并关闭标签页。它不会自己发送请求，也不需要 API Key。如果同步失效，也可以导入从 X Analytics 导出的账号总览和内容 CSV。同步按可恢复的日期窗口检查历史：先补最近 56 天的每日数据，再尝试 X 控件允许的一年内历史；不完整窗口会标记，缺失值不当作零。设置中可选择手动、访问 X 时每日同步，或每六小时后台更新；自动更新默认关闭，原有选择不会自动升级。后台标签页短暂出现但不抢焦点，暂停会停止自动任务。历史保存在本机 IndexedDB，迁移时保留旧存储副本。多次同步会积累比 X 显示更长的历史，并记录每条帖子的增长过程；打开某条帖子在 X 上的分析页，还会补充它前 48 小时的数据和受众。可以下载 Markdown 周报；配置 AI 后，也可以请 AI 简要解读，AI 只会收到汇总数字。
- **更新后无需刷新**：安装或更新 XTOC 后，已打开的 X 标签页可以直接继续使用。

从弹框或目录菜单打开 **Library** 管理书签和高亮。Analytics 和 Settings 有独立入口：

- **Bookmarks**：搜索、标注、在统一文章详情页查看关联高亮、删除和导出已保存的文章和帖子。
- **Highlights**：搜索、筛选、标注、一键回跳原文对应段落、删除和导出已保存的高亮。
- **Analytics**：面向 X Premium 账号的可选本地数据分析；Data & Sync 管理账号、CSV 导入、同步和账号数据删除。
- **Settings**：文章目录显示、可选的 AI 设置、关于和隐私。

Highlights 和书签可导出为 Obsidian 风格的 Markdown：ZIP 中每篇文章或帖子一个笔记（也可在详情页导出单篇 `.md`），包含统一 YAML 属性（`title`、`author`、`source`、`published`、`saved`、`type`、`tags`、`xtoc_id`），高亮以引用 callout 呈现。Highlights 也可导出为 JSON v1。可以导出全部，也可以只导出选中的内容。

可选 AI 每次为一条书签建议最多三个标签和一段简短摘要。在 **Settings** 中选择服务商（OpenAI、Anthropic Claude、Google Gemini、DeepSeek、OpenRouter、通义千问、Moonshot Kimi、xAI Grok，或任意 OpenAI 兼容地址），粘贴 API Key 并连接；XTOC 会读取该服务商的模型列表并预选一个轻量模型。只发送该书签已保存的正文和已有标签名，不发送笔记；点击 **Apply** 前不会修改任何内容。Key 默认只保存在本次浏览器会话中；开启 **Remember on this device** 后，会加密保存在本设备的扩展存储里，不会同步、导出，X 页面也无法读取。费用由服务商收取。

数据都保存在浏览器本地，无需单独注册 XTOC 账号；分析数据不会随高亮导出，可在 Analytics → Data & Sync 中按账号删除。XTOC 会从本地数据恢复原文高亮，但不会把高亮同步到云端。

## 安装

可从 [Chrome 应用商店](https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb)安装 XTOC。

<details>
<summary>从源码安装</summary>

```bash
git clone https://github.com/HiAriesZhou/xtoc.git
cd xtoc/apps/extension
npm install
npm run build
```

然后打开 `chrome://extensions/`，启用开发者模式，点击**加载已解压的扩展程序**，选择 `dist/chromium`。

</details>

## 开发

扩展命令和 DashBye 均在 `apps/extension/` 下运行，以下路径相对于该目录。网站位于 [`apps/web/`](apps/web/README.zh-CN.md)；两个应用各自保留 npm lockfile，不使用根 workspace。

```bash
npm run dev
npm test
npm run build
```

XTOC 仅维护和验证 Chrome。解压构建位于 `dist/chromium`，使用 Manifest V3。

日常调试可运行 `npm run build:dev`，会额外在仓库根目录生成 `dist/chromium-dev`（其他构建仍在 `apps/extension/dist/`）：内容与正式构建相同，但名称为 **XTOC (Development)**，工具栏图标为带斜纹的橙色版本，便于与商店正式版区分。加载该目录代替 `dist/chromium`；它拥有独立的扩展 ID 和本地存储，二者跟随该目录路径，之后再运行 `build:dev` 会原地更新。发布 ZIP 始终使用未改标识的正式构建。

`npm run build:zip` 会构建 Chrome，并生成商店安装包 `release/xtoc-chrome-v<版本>.zip`，同时检查压缩包、Manifest 版本和正式版标识。

## 隐私

正文、高亮、标签、笔记、设置和书签导入进度（你的 X 账号名和最近的书签 ID，用于再次导入时提前停止）保存在 `chrome.storage.local` 中；`unlimitedStorage` 权限仅用于避免保存的正文触及默认本地配额，不授予任何网站访问。`scripting` 权限用于在安装或更新后，让已打开的 X 标签页无需刷新即可继续使用 XTOC，不增加 X/Twitter 以外的网站访问。`alarms` 权限只用于继续你已经开始的 X Analytics 同步，或在你选择之后运行每日或每六小时同步。你自己的 X Analytics 历史保存在本机扩展的 IndexedDB 中，不会随高亮导出。导出由用户主动触发。可选 AI 仅在你主动请求时，将一条书签的已保存正文和标签名直接发给配置的服务商；只按需申请该服务商的域名权限，页面脚本仍限于 X/Twitter。API Key 保存在扩展会话存储中；若选择 **Remember on this device**，则以 AES-GCM 加密（密钥为浏览器生成的不可导出密钥）保存在扩展自己的 IndexedDB 中，可避免明文落盘，但无法防范能控制该设备的人。Key 不会同步、导出或随资料库保存。“Remove key” 会在所有位置删除 Key 并撤销该服务商权限。不添加遥测、X 登录凭据收集、云端资料库或自动上传。

## 项目链接

[产品网站](https://xtoc.arieszhou.com) · [作者 AriesZhou](https://x.com/AriesZhou) · [参与贡献](apps/extension/CONTRIBUTING.md)

## 许可证

MIT，详见 [LICENSE](LICENSE)。
