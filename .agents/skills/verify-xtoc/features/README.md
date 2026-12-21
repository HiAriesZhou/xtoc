# Feature map

Primary surface: built Chrome extension, using the local HTTPS X fixture. Secondary surface: the Next.js website.

| Journey | Reference | Automation status |
| --- | --- | --- |
| Select, highlight, reload, view highlight | [Highlights](clips.md) | `verify.cjs run` |
| Popup headings and pinned panel | [Navigation](navigation.md) | Additional browser journey; not proven by clip run |
| Edit, export, delete highlights | [Library](library.md) | Additional browser journey; highlight run proves rendering only |
| Landing, interactive workbench and navigation | [Website](website.md) | Additional browser journey; not extension proof |
