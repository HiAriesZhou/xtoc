// Samples X's active page theme (Default or Lights out), background, accent
// color, and font from the page rather than OS media preferences.
import { DEFAULT_ACCENT, parseRgb, pickAccentColor, pickTocTheme } from './toc-placement.js';

export const FALLBACK_FONT =
  'TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

const ACCENT_SOURCES =
  '[data-testid="sidebarColumn"] a span, [data-testid="sidebarColumn"] a, [data-testid="twitterArticleReadView"] a, [data-testid="primaryColumn"] a, .x-article-body a, main + aside a';
// X sets its font on text elements, not on <body>, so it is not inherited.
const FONT_SOURCES =
  '[data-testid="sidebarColumn"] h2 span, [data-testid="sidebarColumn"] span, [data-testid="twitterArticleReadView"] span, [data-testid="primaryColumn"] span, main + aside h2, .x-article-body p';

export function readPageThemeName() {
  if (typeof getComputedStyle !== 'function' || typeof document === 'undefined' || !document.body) {
    return { theme: 'light', background: 'rgb(255, 255, 255)', rawBackground: '' };
  }
  const rawBackground = getComputedStyle(document.body).backgroundColor || '';
  const colorScheme = document.documentElement
    ? getComputedStyle(document.documentElement).colorScheme
    : '';
  const theme = pickTocTheme({ background: rawBackground, colorScheme });
  const parsed = parseRgb(rawBackground);
  const background =
    parsed && parsed.alpha > 0
      ? rawBackground
      : theme === 'dark'
        ? 'rgb(0, 0, 0)'
        : 'rgb(255, 255, 255)';
  return { theme, background, rawBackground };
}

export function samplePageTheme() {
  const { theme, background, rawBackground } = readPageThemeName();
  if (typeof getComputedStyle !== 'function' || typeof document === 'undefined') {
    return {
      theme,
      background,
      rawBackground,
      accent: DEFAULT_ACCENT,
      accentSampled: false,
      fontFamily: FALLBACK_FONT
    };
  }
  const accentCandidates = document.querySelectorAll
    ? [...document.querySelectorAll(ACCENT_SOURCES)]
        .slice(0, 40)
        .map((element) => getComputedStyle(element).color)
    : [];
  const textSample = document.querySelector?.(FONT_SOURCES);
  const fontFamily = (textSample && getComputedStyle(textSample).fontFamily) || FALLBACK_FONT;
  return {
    theme,
    background,
    rawBackground,
    accent: pickAccentColor(accentCandidates),
    accentSampled: accentCandidates.length > 0,
    fontFamily
  };
}

export function applyPageTheme(element, sampled = samplePageTheme()) {
  if (!element) return sampled;
  if (element.dataset) {
    element.dataset.theme = sampled.theme;
  }
  if (element.style?.setProperty) {
    element.style.setProperty('--xtoc-bg', sampled.background);
    element.style.setProperty('--xtoc-accent', sampled.accent);
    element.style.setProperty('--xtoc-font', sampled.fontFamily);
  }
  return sampled;
}
