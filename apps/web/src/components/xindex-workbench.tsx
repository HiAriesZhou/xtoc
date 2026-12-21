"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BarChart3,
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileCode2,
  Highlighter,
  Layers,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  buildJsonExport,
  buildObsidianMarkdown,
  DEMO_ARTICLE_ID,
  demoBookmarks,
  demoSections,
  initialDemoHighlights,
  sampleAnalyticsPreview,
  type DemoHighlight,
} from "@/lib/demo-data";

export type WorkbenchTab = "article" | "highlights" | "library" | "analytics";

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

type HighlightPiece =
  | { kind: "text"; value: string }
  | { kind: "mark"; highlight: DemoHighlight };

function splitParagraphByHighlights(
  paragraph: string,
  highlights: DemoHighlight[]
): HighlightPiece[] {
  const matches: Array<{ start: number; end: number; highlight: DemoHighlight }> = [];
  for (const hl of highlights) {
    const idx = paragraph.indexOf(hl.text);
    if (idx !== -1) {
      matches.push({ start: idx, end: idx + hl.text.length, highlight: hl });
    }
  }
  if (matches.length === 0) return [{ kind: "text", value: paragraph }];
  matches.sort((a, b) => a.start - b.start);

  const pieces: HighlightPiece[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start < cursor) continue;
    if (m.start > cursor) {
      pieces.push({ kind: "text", value: paragraph.slice(cursor, m.start) });
    }
    pieces.push({ kind: "mark", highlight: m.highlight });
    cursor = m.end;
  }
  if (cursor < paragraph.length) {
    pieces.push({ kind: "text", value: paragraph.slice(cursor) });
  }
  return pieces;
}

export function XIndexWorkbench({
  initialTab = "article",
  compact = false,
}: {
  initialTab?: WorkbenchTab;
  compact?: boolean;
}) {
  const [tab, setTab] = useState<WorkbenchTab>(initialTab);
  const [theme, setTheme] = useState<"default" | "lights-out">("default");
  const [highlights, setHighlights] = useState<DemoHighlight[]>(initialDemoHighlights);
  const [activeSectionId, setActiveSectionId] = useState<string>(demoSections[0].id);
  const [tocCollapsed, setTocCollapsed] = useState(false);
  const [tocPoppedOut, setTocPoppedOut] = useState(false);

  // Selection highlight state in Article tab
  const [pendingSelection, setPendingSelection] = useState<{
    text: string;
    sectionId: string;
  } | null>(null);

  // In-article highlight popover state
  const [popoverId, setPopoverId] = useState<string | null>(null);
  const [popoverNote, setPopoverNote] = useState("");
  const [pulsingId, setPulsingId] = useState<string | null>(null);

  // Highlights tab state
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState("");
  const [editTagInput, setEditTagInput] = useState("");

  // Library tab state
  const [selectedBookmarkId, setSelectedBookmarkId] = useState<string>(DEMO_ARTICLE_ID);
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(true);

  // Analytics tab progressive disclosure state
  const [showAnalyticsSample, setShowAnalyticsSample] = useState(false);

  // Status toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const articleBodyRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const articleHighlights = useMemo(
    () => highlights.filter((h) => h.articleId === DEMO_ARTICLE_ID),
    [highlights]
  );

  const sectionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const h of articleHighlights) {
      map.set(h.sectionId, (map.get(h.sectionId) ?? 0) + 1);
    }
    return map;
  }, [articleHighlights]);

  const activePopoverHighlight = useMemo(
    () => articleHighlights.find((h) => h.id === popoverId) ?? null,
    [articleHighlights, popoverId]
  );

  const openPopover = useCallback((hl: DemoHighlight) => {
    setPopoverId(hl.id);
    setPopoverNote(hl.note);
  }, []);

  useEffect(() => {
    if (!popoverId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPopoverId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [popoverId]);

  const handleSelectionCheck = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !articleBodyRef.current) {
      setPendingSelection(null);
      return;
    }
    const text = sel.toString().trim();
    if (text.length < 14 || text.length > 320 || text.includes("\n")) {
      setPendingSelection(null);
      return;
    }
    const anchorEl =
      sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
    const focusEl =
      sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode?.parentElement;
    if (
      !anchorEl ||
      !focusEl ||
      !articleBodyRef.current.contains(anchorEl) ||
      !articleBodyRef.current.contains(focusEl)
    ) {
      setPendingSelection(null);
      return;
    }
    const anchorParagraph = anchorEl.closest("p");
    const focusParagraph = focusEl.closest("p");
    if (!anchorParagraph || anchorParagraph !== focusParagraph) {
      setPendingSelection(null);
      return;
    }
    const secEl = anchorParagraph.closest("[data-section-id]");
    const sectionId = secEl?.getAttribute("data-section-id");
    if (!sectionId) {
      setPendingSelection(null);
      return;
    }
    const paraText = anchorParagraph.textContent ?? "";
    const start = paraText.indexOf(text);
    if (start === -1) {
      setPendingSelection(null);
      return;
    }
    const end = start + text.length;
    const overlapsExisting = articleHighlights
      .filter((h) => h.sectionId === sectionId)
      .some((h) => {
        const hStart = paraText.indexOf(h.text);
        if (hStart === -1) return false;
        const hEnd = hStart + h.text.length;
        return start < hEnd && end > hStart;
      });
    if (overlapsExisting) {
      setPendingSelection(null);
      return;
    }
    setPendingSelection({ text, sectionId });
  }, [articleHighlights]);

  const savePendingHighlight = useCallback(() => {
    if (!pendingSelection) return;
    const duplicate = highlights.some(
      (h) => h.articleId === DEMO_ARTICLE_ID && h.text === pendingSelection.text
    );
    if (duplicate) {
      showToast("That passage is already highlighted.");
      setPendingSelection(null);
      window.getSelection()?.removeAllRanges();
      return;
    }
    const created: DemoHighlight = {
      id: `hl-user-${Date.now()}`,
      articleId: DEMO_ARTICLE_ID,
      sectionId: pendingSelection.sectionId,
      text: pendingSelection.text,
      tags: ["demo"],
      note: "",
      createdAt: new Date().toISOString(),
    };
    setHighlights((prev) => [created, ...prev]);
    setPendingSelection(null);
    window.getSelection()?.removeAllRanges();
    openPopover(created);
    showToast("Highlighted in place. Reading Map dot updated.");
  }, [highlights, openPopover, pendingSelection, showToast]);

  const savePopoverNote = useCallback(() => {
    if (!popoverId) return;
    setHighlights((prev) =>
      prev.map((h) => (h.id === popoverId ? { ...h, note: popoverNote.trim() } : h))
    );
    setPopoverId(null);
    showToast("Note saved to local demo library.");
  }, [popoverId, popoverNote, showToast]);

  const removeHighlight = useCallback(
    (id: string) => {
      setHighlights((prev) => prev.filter((h) => h.id !== id));
      if (popoverId === id) setPopoverId(null);
      if (editingId === id) setEditingId(null);
      showToast("Highlight removed.");
    },
    [editingId, popoverId, showToast]
  );

  const jumpToHighlight = useCallback((hl: DemoHighlight) => {
    if (hl.articleId !== DEMO_ARTICLE_ID) {
      setSelectedBookmarkId(hl.articleId);
      setTab("library");
      return;
    }
    setTab("article");
    setActiveSectionId(hl.sectionId);
    setPulsingId(hl.id);
    window.setTimeout(() => {
      const mark = document.querySelector(`[data-hl-id="${hl.id}"]`);
      if (mark instanceof HTMLElement) {
        mark.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);
    window.setTimeout(() => setPulsingId((cur) => (cur === hl.id ? null : cur)), 2000);
  }, []);

  const jumpToSection = useCallback((sectionId: string) => {
    setActiveSectionId(sectionId);
    const el = document.getElementById(`wb-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const filteredHighlights = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return highlights;
    return highlights.filter((h) => {
      const bm = demoBookmarks.find((b) => b.id === h.articleId);
      return (
        h.text.toLowerCase().includes(q) ||
        h.note.toLowerCase().includes(q) ||
        h.tags.some((t) => t.toLowerCase().includes(q)) ||
        (bm?.title.toLowerCase().includes(q) ?? false)
      );
    });
  }, [highlights, query]);

  const selectedBookmark = useMemo(
    () => demoBookmarks.find((b) => b.id === selectedBookmarkId) ?? demoBookmarks[0],
    [selectedBookmarkId]
  );

  const selectedBookmarkHighlights = useMemo(
    () => highlights.filter((h) => h.articleId === selectedBookmark.id),
    [highlights, selectedBookmark.id]
  );

  const obsidianMarkdown = useMemo(
    () => buildObsidianMarkdown(selectedBookmark, selectedBookmarkHighlights),
    [selectedBookmark, selectedBookmarkHighlights]
  );

  const resetDemo = useCallback(() => {
    setHighlights(initialDemoHighlights);
    setPopoverId(null);
    setEditingId(null);
    setPendingSelection(null);
    setQuery("");
    setTocCollapsed(false);
    setTocPoppedOut(false);
    showToast("Sample workspace restored.");
  }, [showToast]);

  const startEditRow = useCallback((hl: DemoHighlight) => {
    setEditingId(hl.id);
    setEditNote(hl.note);
    setEditTagInput(hl.tags.join(", "));
  }, []);

  const saveEditRow = useCallback(
    (id: string) => {
      const parsedTags = Array.from(
        new Set(
          editTagInput
            .split(/[,，]/)
            .map((t) => t.trim().toLowerCase().replace(/^#/, ""))
            .filter(Boolean)
        )
      );
      setHighlights((prev) =>
        prev.map((h) => (h.id === id ? { ...h, note: editNote.trim(), tags: parsedTags } : h))
      );
      setEditingId(null);
      showToast("Highlight updated.");
    },
    [editNote, editTagInput, showToast]
  );

  const quickHighlightSentence = useCallback(() => {
    const candidate =
      "An inline table of contents turns a wall of text into a navigable map.";
    const existing = highlights.find(
      (h) => h.articleId === DEMO_ARTICLE_ID && h.text === candidate
    );
    if (existing) {
      openPopover(existing);
      jumpToSection("sec-reading-map");
      return;
    }
    const created: DemoHighlight = {
      id: `hl-quick-${Date.now()}`,
      articleId: DEMO_ARTICLE_ID,
      sectionId: "sec-reading-map",
      text: candidate,
      tags: ["reading-map"],
      note: "Added via quick-try button.",
      createdAt: new Date().toISOString(),
    };
    setHighlights((prev) => [created, ...prev]);
    setActiveSectionId("sec-reading-map");
    openPopover(created);
    showToast("Highlighted in place. Section 2 now shows 2 highlights.");
  }, [highlights, jumpToSection, openPopover, showToast]);

  return (
    <section
      className={`xi-wb ${theme === "lights-out" ? "is-dark" : ""} ${compact ? "is-compact" : ""}`}
      aria-label="Interactive XIndex workspace preview"
    >
      <div className="xi-wb-bar">
        <div className="xi-wb-tabs" role="tablist" aria-label="XIndex surfaces">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "article"}
            className={tab === "article" ? "is-active" : undefined}
            onClick={() => setTab("article")}
          >
            <BookOpen aria-hidden="true" size={15} />
            <span>Article &amp; Reading Map</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "highlights"}
            className={tab === "highlights" ? "is-active" : undefined}
            onClick={() => setTab("highlights")}
          >
            <Highlighter aria-hidden="true" size={15} />
            <span>Highlights</span>
            <span className="xi-tab-badge">{highlights.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "library"}
            className={tab === "library" ? "is-active" : undefined}
            onClick={() => setTab("library")}
          >
            <BookMarked aria-hidden="true" size={15} />
            <span>Library</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "analytics"}
            className={tab === "analytics" ? "is-active" : undefined}
            onClick={() => setTab("analytics")}
          >
            <BarChart3 aria-hidden="true" size={15} />
            <span>Analytics</span>
            <span className="xi-tab-pill">Opt-in</span>
          </button>
        </div>

        <div className="xi-wb-controls">
          <div className="xi-theme-toggle" role="group" aria-label="X surface theme">
            <button
              type="button"
              aria-pressed={theme === "default"}
              className={theme === "default" ? "is-active" : undefined}
              onClick={() => setTheme("default")}
            >
              <Sun aria-hidden="true" size={13} />
              <span>Default</span>
            </button>
            <button
              type="button"
              aria-pressed={theme === "lights-out"}
              className={theme === "lights-out" ? "is-active" : undefined}
              onClick={() => setTheme("lights-out")}
            >
              <Moon aria-hidden="true" size={13} />
              <span>Lights out</span>
            </button>
          </div>
          <button
            type="button"
            className="xi-wb-reset"
            onClick={resetDemo}
            title="Reset sample highlights"
          >
            <RotateCcw aria-hidden="true" size={13} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="xi-wb-stage">
        {tab === "article" && (
          <div className="xi-article-grid">
            <article className="xi-article-col" ref={articleBodyRef} onMouseUp={handleSelectionCheck}>
              <div className="xi-article-meta">
                <span className="xi-article-avatar" aria-hidden="true">XI</span>
                <div>
                  <strong>XIndex Notes</strong>
                  <span>@xindex_demo · Dec 10 · Sample X Article</span>
                </div>
                <button
                  type="button"
                  className="xi-quick-hl-btn"
                  onClick={quickHighlightSentence}
                >
                  <Plus aria-hidden="true" size={13} />
                  <span>Try adding a highlight</span>
                </button>
              </div>

              <h3 className="xi-article-title">The art of keeping your place on X</h3>
              <p className="xi-article-hint">
                Select any sentence below to highlight it in place, or click an amber highlight to open the in-article popover.
              </p>

              {pendingSelection && (
                <div className="xi-selection-bar" role="region" aria-label="Highlight selection action">
                  <span>{pendingSelection.text.length} chars selected</span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={savePendingHighlight}
                  >
                    <Highlighter aria-hidden="true" size={13} />
                    <span>Highlight</span>
                  </button>
                </div>
              )}

              <div className="xi-article-sections">
                {demoSections.map((sec) => {
                  const secHighlights = articleHighlights.filter((h) => h.sectionId === sec.id);
                  return (
                    <section
                      key={sec.id}
                      id={`wb-${sec.id}`}
                      data-section-id={sec.id}
                      className="xi-article-sec"
                      onClick={() => setActiveSectionId(sec.id)}
                    >
                      <h4>{sec.title}</h4>
                      {sec.paragraphs.map((para, pIdx) => {
                        const pieces = splitParagraphByHighlights(para, secHighlights);
                        return (
                          <p key={pIdx}>
                            {pieces.map((piece, idx) =>
                              piece.kind === "text" ? (
                                <span key={idx}>{piece.value}</span>
                              ) : (
                                <mark
                                  key={piece.highlight.id}
                                  data-hl-id={piece.highlight.id}
                                  className={`xi-hl-mark ${pulsingId === piece.highlight.id ? "is-pulsing" : ""} ${popoverId === piece.highlight.id ? "is-selected" : ""}`}
                                  tabIndex={0}
                                  role="button"
                                  aria-label={`Inspect highlight: ${piece.highlight.text.slice(0, 48)}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openPopover(piece.highlight);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      openPopover(piece.highlight);
                                    }
                                  }}
                                >
                                  {piece.highlight.text}
                                </mark>
                              )
                            )}
                          </p>
                        );
                      })}
                    </section>
                  );
                })}
              </div>

              {activePopoverHighlight && (
                <aside
                  className="xi-hl-popover"
                  role="dialog"
                  aria-label="In-article highlight popover"
                >
                  <div className="xi-hl-popover-head">
                    <span className="xi-hl-popover-label">
                      <Highlighter aria-hidden="true" size={13} />
                      In-article highlight
                    </span>
                    <button
                      type="button"
                      className="xi-icon-btn"
                      aria-label="Close highlight popover"
                      onClick={() => setPopoverId(null)}
                    >
                      <X aria-hidden="true" size={14} />
                    </button>
                  </div>
                  <blockquote className="xi-hl-popover-quote">
                    {activePopoverHighlight.text}
                  </blockquote>
                  <label className="xi-field-label" htmlFor="wb-popover-note">
                    Note
                  </label>
                  <textarea
                    id="wb-popover-note"
                    rows={2}
                    value={popoverNote}
                    onChange={(e) => setPopoverNote(e.target.value)}
                    placeholder="Add a short note about why this passage matters..."
                  />
                  <div className="xi-hl-popover-foot">
                    <button
                      type="button"
                      className="xi-btn-danger-ghost"
                      onClick={() => removeHighlight(activePopoverHighlight.id)}
                    >
                      <Trash2 aria-hidden="true" size={13} />
                      <span>Remove</span>
                    </button>
                    <div className="xi-hl-popover-right">
                      <button
                        type="button"
                        className="xi-btn-ghost"
                        onClick={() => {
                          setPopoverId(null);
                          setSelectedBookmarkId(activePopoverHighlight.articleId);
                          setTab("library");
                        }}
                      >
                        <span>Open in Library</span>
                        <ArrowUpRight aria-hidden="true" size={13} />
                      </button>
                      <button type="button" className="xi-btn-accent" onClick={savePopoverNote}>
                        Save note
                      </button>
                    </div>
                  </div>
                </aside>
              )}
            </article>

            <aside className="xi-rail-col" aria-label="Reading Map table of contents">
              <div className={`xi-toc-card ${tocPoppedOut ? "is-popped" : ""}`}>
                <div className="xi-toc-head">
                  <div className="xi-toc-title-row">
                    <span>Contents</span>
                    <span className="xi-toc-count">{articleHighlights.length} hl</span>
                  </div>
                  <div className="xi-toc-actions">
                    <button
                      type="button"
                      className="xi-toc-icon-btn"
                      onClick={() => setTocPoppedOut((v) => !v)}
                      title={tocPoppedOut ? "Dock to right column" : "Pop out floating panel"}
                      aria-label={tocPoppedOut ? "Dock to right column" : "Pop out floating panel"}
                    >
                      <Layers aria-hidden="true" size={13} />
                    </button>
                    <button
                      type="button"
                      className="xi-toc-icon-btn"
                      onClick={() => setTocCollapsed((v) => !v)}
                      title={tocCollapsed ? "Expand contents" : "Collapse contents"}
                      aria-label={tocCollapsed ? "Expand contents" : "Collapse contents"}
                      aria-expanded={!tocCollapsed}
                    >
                      {tocCollapsed ? (
                        <ChevronDown aria-hidden="true" size={14} />
                      ) : (
                        <ChevronUp aria-hidden="true" size={14} />
                      )}
                    </button>
                  </div>
                </div>

                {!tocCollapsed && (
                  <ol className="xi-toc-list">
                    {demoSections.map((sec) => {
                      const count = sectionCounts.get(sec.id) ?? 0;
                      const isActive = activeSectionId === sec.id;
                      return (
                        <li key={sec.id}>
                          <button
                            type="button"
                            className={`xi-toc-item ${isActive ? "is-active" : ""}`}
                            onClick={() => jumpToSection(sec.id)}
                            title={sec.title}
                          >
                            <span className="xi-toc-item-label">{sec.title}</span>
                            {count > 0 && (
                              <span
                                className="xi-toc-dot-wrap"
                                aria-label={`${count} ${count === 1 ? "highlight" : "highlights"} in this section`}
                              >
                                <span className="xi-toc-dot" aria-hidden="true" />
                                {count > 1 && <span className="xi-toc-dot-num">{count}</span>}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}

                <div className="xi-toc-foot">
                  <span>{tocPoppedOut ? "Floating panel mode" : "Inline in X right column"}</span>
                  <button type="button" onClick={() => setTab("highlights")}>
                    View all highlights
                  </button>
                </div>
              </div>

              <div className="xi-rail-legend">
                <p>
                  <span className="xi-toc-dot" aria-hidden="true" /> Amber dots mark sections with saved highlights. Hover or click any heading to jump.
                </p>
              </div>
            </aside>
          </div>
        )}

        {tab === "highlights" && (
          <div className="xi-highlights-pane">
            <div className="xi-pane-toolbar">
              <label className="xi-search-box">
                <Search aria-hidden="true" size={15} />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search highlight text, tags, notes, or article titles..."
                  aria-label="Search sample highlights"
                />
              </label>
              <div className="xi-pane-actions">
                <button
                  type="button"
                  className="xi-btn-ghost"
                  onClick={() => {
                    triggerDownload(
                      "xindex-sample-highlights.md",
                      buildObsidianMarkdown(demoBookmarks[0], articleHighlights),
                      "text/markdown;charset=utf-8"
                    );
                    showToast("Downloaded sample Obsidian Markdown (.md).");
                  }}
                >
                  <Download aria-hidden="true" size={14} />
                  <span>Markdown</span>
                </button>
                <button
                  type="button"
                  className="xi-btn-ghost"
                  onClick={() => {
                    triggerDownload(
                      "xindex-sample-export.json",
                      buildJsonExport(demoBookmarks, highlights),
                      "application/json;charset=utf-8"
                    );
                    showToast("Downloaded sample JSON export (version 1).");
                  }}
                >
                  <FileCode2 aria-hidden="true" size={14} />
                  <span>JSON</span>
                </button>
              </div>
            </div>

            <div className="xi-hl-list">
              {highlights.length === 0 ? (
                <div className="xi-empty-box">
                  <p>No sample highlights left.</p>
                  <button
                    type="button"
                    className="xi-btn-ghost"
                    onClick={() => {
                      setHighlights(initialDemoHighlights);
                      setQuery("");
                      setPopoverId(null);
                      setEditingId(null);
                      showToast("Restored sample highlights.");
                    }}
                  >
                    <RotateCcw aria-hidden="true" size={14} />
                    <span>Reset sample highlights</span>
                  </button>
                </div>
              ) : filteredHighlights.length === 0 ? (
                <div className="xi-empty-box">
                  <p>No sample highlights match &ldquo;{query}&rdquo;.</p>
                  <button type="button" className="xi-btn-ghost" onClick={() => setQuery("")}>
                    Clear search
                  </button>
                </div>
              ) : (
                filteredHighlights.map((hl) => {
                  const bm = demoBookmarks.find((b) => b.id === hl.articleId);
                  const isEditing = editingId === hl.id;
                  return (
                    <article key={hl.id} className="xi-hl-row">
                      <div className="xi-hl-row-meta">
                        <span className="xi-hl-row-source">
                          {bm?.title ?? "Saved article"} · {bm?.authorHandle ?? "@x"}
                        </span>
                        <div className="xi-hl-row-actions">
                          <button
                            type="button"
                            className="xi-link-btn"
                            onClick={() => jumpToHighlight(hl)}
                          >
                            <span>Jump to passage</span>
                            <ArrowUpRight aria-hidden="true" size={13} />
                          </button>
                          <button
                            type="button"
                            className="xi-link-btn"
                            onClick={() => (isEditing ? setEditingId(null) : startEditRow(hl))}
                          >
                            {isEditing ? "Cancel" : "Edit"}
                          </button>
                          <button
                            type="button"
                            className="xi-link-btn is-danger"
                            onClick={() => removeHighlight(hl.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <blockquote className="xi-hl-row-quote">{hl.text}</blockquote>

                      {isEditing ? (
                        <form
                          className="xi-inline-edit"
                          onSubmit={(e) => {
                            e.preventDefault();
                            saveEditRow(hl.id);
                          }}
                        >
                          <div className="xi-inline-edit-grid">
                            <label>
                              <span>Tags (comma separated)</span>
                              <input
                                type="text"
                                value={editTagInput}
                                onChange={(e) => setEditTagInput(e.target.value)}
                                placeholder="reading, workflow"
                              />
                            </label>
                            <label>
                              <span>Note</span>
                              <input
                                type="text"
                                value={editNote}
                                onChange={(e) => setEditNote(e.target.value)}
                                placeholder="Why this passage mattered"
                              />
                            </label>
                          </div>
                          <div className="xi-inline-edit-actions">
                            <button type="submit" className="xi-btn-accent">
                              Save changes
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="xi-hl-row-foot">
                          {hl.note && <p className="xi-hl-row-note">{hl.note}</p>}
                          <div className="xi-tag-row">
                            {hl.tags.map((tag) => (
                              <span key={tag} className="xi-tag">
                                #{tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </div>
        )}

        {tab === "library" && (
          <div className="xi-library-grid">
            <div className="xi-library-list" aria-label="Saved articles and posts">
              <div className="xi-library-list-head">
                <strong>Saved items</strong>
                <span>{demoBookmarks.length}</span>
              </div>
              {demoBookmarks.map((bm) => {
                const count = highlights.filter((h) => h.articleId === bm.id).length;
                const active = bm.id === selectedBookmark.id;
                return (
                  <button
                    key={bm.id}
                    type="button"
                    className={`xi-bm-row ${active ? "is-active" : ""}`}
                    onClick={() => setSelectedBookmarkId(bm.id)}
                  >
                    <div className="xi-bm-row-top">
                      <span className="xi-bm-type">{bm.type}</span>
                      {count > 0 && (
                        <span className="xi-bm-hl-pill">
                          <span className="xi-toc-dot" aria-hidden="true" />
                          {count}
                        </span>
                      )}
                    </div>
                    <strong className="xi-bm-title">{bm.title}</strong>
                    <span className="xi-bm-sub">
                      {bm.authorHandle} · Saved {bm.savedAt}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="xi-library-detail" aria-label="Unified article detail drawer">
              <div className="xi-detail-head">
                <div>
                  <span className="xi-detail-kicker">
                    {selectedBookmark.type === "article" ? "X Article" : "X Post"} · {selectedBookmark.authorHandle}
                  </span>
                  <h3>{selectedBookmark.title}</h3>
                </div>
                <button
                  type="button"
                  className="xi-btn-accent"
                  onClick={() => {
                    triggerDownload(
                      `${selectedBookmark.id}.md`,
                      obsidianMarkdown,
                      "text/markdown;charset=utf-8"
                    );
                    showToast(`Exported ${selectedBookmark.title} as Obsidian .md`);
                  }}
                >
                  <Download aria-hidden="true" size={14} />
                  <span>Export .md</span>
                </button>
              </div>

              <p className="xi-detail-summary">{selectedBookmark.summary}</p>

              <div className="xi-tag-row">
                {selectedBookmark.tags.map((tag) => (
                  <span key={tag} className="xi-tag">
                    #{tag}
                  </span>
                ))}
              </div>

              <div className="xi-detail-section">
                <div className="xi-detail-sec-head">
                  <h4>Highlights ({selectedBookmarkHighlights.length})</h4>
                  {selectedBookmark.id === DEMO_ARTICLE_ID && (
                    <button
                      type="button"
                      className="xi-link-btn"
                      onClick={() => setTab("article")}
                    >
                      <span>Open article view</span>
                      <ExternalLink aria-hidden="true" size={13} />
                    </button>
                  )}
                </div>
                {selectedBookmarkHighlights.length === 0 ? (
                  <p className="xi-muted-copy">No highlights linked to this item yet.</p>
                ) : (
                  <ul className="xi-detail-hl-list">
                    {selectedBookmarkHighlights.map((hl) => (
                      <li key={hl.id}>
                        <p>&ldquo;{hl.text}&rdquo;</p>
                        <div className="xi-detail-hl-meta">
                          <span>{hl.note || "No note"}</span>
                          {selectedBookmark.id === DEMO_ARTICLE_ID && (
                            <button
                              type="button"
                              className="xi-link-btn"
                              onClick={() => jumpToHighlight(hl)}
                            >
                              Jump in article
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="xi-detail-section">
                <div className="xi-detail-sec-head">
                  <h4>Obsidian YAML frontmatter preview</h4>
                  <button
                    type="button"
                    className="xi-link-btn"
                    onClick={() => setShowMarkdownPreview((v) => !v)}
                  >
                    {showMarkdownPreview ? "Hide" : "Show"}
                  </button>
                </div>
                {showMarkdownPreview && (
                  <pre className="xi-md-preview">
                    <code>{obsidianMarkdown}</code>
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "analytics" && (
          <div className="xi-analytics-pane">
            {!showAnalyticsSample ? (
              <div className="xi-analytics-empty">
                <span className="xi-analytics-badge">Optional X Premium module</span>
                <h3>Local Analytics stays out of your way until you opt in</h3>
                <p>
                  XIndex is built for reading first. If you have X Premium and want to keep a local
                  copy of your own X Analytics history in IndexedDB, you can connect it from the
                  Analytics page in Chrome. No telemetry is ever sent to a server.
                </p>
                <div className="xi-analytics-empty-actions">
                  <button
                    type="button"
                    className="xi-btn-accent"
                    onClick={() => setShowAnalyticsSample(true)}
                  >
                    <Sparkles aria-hidden="true" size={14} />
                    <span>Preview sample data</span>
                  </button>
                  <button
                    type="button"
                    className="xi-btn-ghost"
                    onClick={() => setTab("article")}
                  >
                    <span>Back to Reading Map</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="xi-analytics-preview">
                <div className="xi-analytics-banner">
                  <div>
                    <strong>Sample data preview</strong>
                    <span>
                      {sampleAnalyticsPreview.account} · {sampleAnalyticsPreview.range} · Read-only mockup, not your account
                    </span>
                  </div>
                  <button
                    type="button"
                    className="xi-btn-ghost"
                    onClick={() => setShowAnalyticsSample(false)}
                  >
                    Hide sample
                  </button>
                </div>

                <div className="xi-kpi-grid">
                  {sampleAnalyticsPreview.metrics.map((m) => (
                    <div key={m.label} className="xi-kpi-card">
                      <span>{m.label}</span>
                      <strong>{m.value}</strong>
                      <small>{m.delta}</small>
                    </div>
                  ))}
                </div>

                <div className="xi-chart-card">
                  <div className="xi-chart-head">
                    <strong>Daily impressions (sample)</strong>
                    <span>Stored locally in IndexedDB when synced</span>
                  </div>
                  <div className="xi-bars" role="img" aria-label="Sample 7-day daily impressions bar chart">
                    {sampleAnalyticsPreview.dailyBars.map((b) => (
                      <div key={b.day} className="xi-bar-col">
                        <div className="xi-bar-track">
                          <div className="xi-bar-fill" style={{ height: `${b.pct}%` }} />
                        </div>
                        <span>{b.day}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {toast && (
        <div className="xi-wb-toast" role="status" aria-live="polite">
          <Check aria-hidden="true" size={14} />
          <span>{toast}</span>
        </div>
      )}
    </section>
  );
}
