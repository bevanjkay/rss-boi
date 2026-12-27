import type { CustomTheme, ReadingPreferences } from "@rss-boi/shared";
import { composite, contrastRatio, ensureContrast, fromHslTriplet, mix, shiftLightness, toHslTriplet } from "./color";

export type ThemeScheme = "dark" | "light";
export type ThemeTokens = Record<string, string>;

export interface ThemeDefinition {
  accent: string;
  background: string;
  id: string;
  name: string;
  text: string;
  /** Hand-tuned tokens that override derivation, so Midnight stays exactly as it was. */
  tokens?: ThemeTokens;
}

export const PRESET_THEMES: ThemeDefinition[] = [
  {
    id: "midnight",
    name: "Midnight",
    background: "#0f1114",
    text: "#ecf0f3",
    accent: "#df762b",
    tokens: {
      "background": "220 14% 7%",
      "foreground": "210 20% 94%",
      "card": "215 14% 11%",
      "card-foreground": "210 20% 94%",
      "primary": "27 73% 52%",
      "primary-foreground": "24 80% 8%",
      "secondary": "215 12% 16%",
      "secondary-foreground": "210 20% 86%",
      "muted": "215 12% 16%",
      "muted-foreground": "215 12% 64%",
      "accent": "215 12% 16%",
      "accent-foreground": "210 20% 94%",
      "border": "215 12% 20%",
      "input": "215 10% 43%",
      "ring": "27 73% 52%",
      "sidebar": "215 14% 9%",
      "sidebar-foreground": "215 12% 72%",
      "sidebar-accent": "215 12% 14%",
      "sidebar-accent-foreground": "210 20% 94%",
      "sidebar-border": "215 12% 18%",
      "reading-foreground": "210 16% 85%",
    },
  },
  {
    id: "daylight",
    name: "Daylight",
    background: "#f7f7f5",
    text: "#1c1e22",
    accent: "#b4530f",
  },
  {
    id: "paper",
    name: "Paper",
    background: "#f3ecdf",
    text: "#2d2620",
    accent: "#a4470e",
  },
  {
    id: "slate",
    name: "Slate",
    background: "#1d222b",
    text: "#dfe5ec",
    accent: "#f0a060",
  },
  {
    id: "ink",
    name: "Ink",
    background: "#000000",
    text: "#e4e4e4",
    accent: "#ff8b3d",
  },
  {
    id: "high-contrast",
    name: "High contrast",
    background: "#000000",
    text: "#ffffff",
    accent: "#ffc53d",
  },
];

export const DEFAULT_LIGHT_THEME = "daylight";
export const DEFAULT_DARK_THEME = "midnight";

// A little over WCAG AA's 4.5, to leave room for rounding into HSL.
const MINIMUM_TEXT_CONTRAST = 4.6;
const TINT_ALPHA = 0.15;

const STATUS_NAMES = ["destructive", "success", "warning"];

// Status hues stay fixed per scheme so their meaning never depends on a custom theme.
const STATUS_TOKENS: Record<ThemeScheme, ThemeTokens> = {
  dark: {
    "destructive": "0 65% 68%",
    "destructive-foreground": "0 50% 10%",
    "success": "152 55% 58%",
    "warning": "38 85% 60%",
  },
  light: {
    "destructive": "0 62% 44%",
    "destructive-foreground": "0 0% 100%",
    "success": "152 62% 28%",
    "warning": "32 90% 34%",
  },
};

/** Dark when white text reads better on the background than black does, and light otherwise. */
export function getThemeScheme({ background }: Pick<ThemeDefinition, "background">): ThemeScheme {
  return contrastRatio(background, "#ffffff") >= contrastRatio(background, "#000000")
    ? "dark"
    : "light";
}

/**
 * How far surfaces can step away from the background, from 1 down to 0, while
 * one text colour still reads on all of them. Mid tones have little to spare.
 */
function getSurfaceScale(background: string, scheme: ThemeScheme, furthestStep: number) {
  const strongestText = scheme === "dark"
    ? "#ffffff"
    : "#000000";
  const reads = (scale: number) => contrastRatio(strongestText, shiftLightness(background, furthestStep * scale)) >= MINIMUM_TEXT_CONTRAST;

  return [1, 0.75, 0.5, 0.25].find(reads) ?? 0;
}

function getAccentTokens(accent: string, background: string): ThemeTokens {
  const dark = getThemeScheme({ background }) === "dark"
    ? mix(background, "#000000", 0.6)
    : "#111111";
  const onAccent = contrastRatio(accent, "#ffffff") >= contrastRatio(accent, dark)
    ? "#ffffff"
    : dark;

  return {
    "primary": toHslTriplet(accent),
    "primary-foreground": toHslTriplet(ensureContrast(onAccent, [accent], MINIMUM_TEXT_CONTRAST)),
    "ring": toHslTriplet(accent),
  };
}

/** Every app token from three colours: surfaces step away from the background, text is held to WCAG AA. */
export function deriveThemeTokens(theme: ThemeDefinition): ThemeTokens {
  const scheme = getThemeScheme(theme);
  const { accent, background } = theme;
  const isDark = scheme === "dark";
  const step = (delta: number) => shiftLightness(background, isDark
    ? delta
    : -delta);
  const scale = getSurfaceScale(background, scheme, isDark
    ? 0.075
    : -0.07);
  const textStep = (delta: number) => step(delta * scale);

  // Light cards step towards white, so even a near-white page keeps a visible reading pane.
  const card = isDark
    ? textStep(0.035)
    : mix(background, "#ffffff", 0.75);
  const secondary = textStep(isDark ? 0.075 : 0.05);
  const border = step(isDark ? 0.11 : 0.11);
  const sidebar = textStep(isDark ? 0.015 : 0.025);
  const sidebarAccent = textStep(isDark ? 0.06 : 0.07);
  const sidebarBorder = step(isDark ? 0.095 : 0.1);

  const foreground = ensureContrast(theme.text, [
    background,
    card,
    secondary,
    sidebarAccent,
  ], MINIMUM_TEXT_CONTRAST);
  const reading = ensureContrast(mix(foreground, background, 0.12), [card], MINIMUM_TEXT_CONTRAST);
  const secondaryForeground = ensureContrast(mix(foreground, background, 0.1), [secondary], MINIMUM_TEXT_CONTRAST);
  const mutedForeground = ensureContrast(mix(foreground, background, 0.4), [background, card, secondary], MINIMUM_TEXT_CONTRAST);
  const sidebarForeground = ensureContrast(mix(foreground, background, 0.25), [sidebar, sidebarAccent], MINIMUM_TEXT_CONTRAST);
  const input = ensureContrast(mix(background, foreground, 0.4), [background, card], 3);

  return {
    "background": toHslTriplet(background),
    "foreground": toHslTriplet(foreground),
    "card": toHslTriplet(card),
    "card-foreground": toHslTriplet(foreground),
    ...getAccentTokens(accent, background),
    "secondary": toHslTriplet(secondary),
    "secondary-foreground": toHslTriplet(secondaryForeground),
    "muted": toHslTriplet(secondary),
    "muted-foreground": toHslTriplet(mutedForeground),
    "accent": toHslTriplet(secondary),
    "accent-foreground": toHslTriplet(foreground),
    "border": toHslTriplet(border),
    "input": toHslTriplet(input),
    "sidebar": toHslTriplet(sidebar),
    "sidebar-foreground": toHslTriplet(sidebarForeground),
    "sidebar-accent": toHslTriplet(sidebarAccent),
    "sidebar-accent-foreground": toHslTriplet(foreground),
    "sidebar-border": toHslTriplet(sidebarBorder),
    "reading-foreground": toHslTriplet(reading),
  };
}

/**
 * A status colour that reads as text on the page and on cards, with the tint
 * for its badges. Some mid-toned cards leave no room for a tint, so there the
 * badge goes without.
 */
function getStatusColors(color: string, background: string, card: string) {
  let text = color;

  // The tint follows the text colour, so give the pair a few passes to settle.
  for (let pass = 0; pass < 4; pass++) {
    text = ensureContrast(text, [
      background,
      card,
      composite(text, card, TINT_ALPHA),
    ], MINIMUM_TEXT_CONTRAST);
  }

  const tint = composite(text, card, TINT_ALPHA);

  return contrastRatio(text, tint) >= 4.5
    ? { text, tint }
    : {
        text: ensureContrast(color, [background, card], MINIMUM_TEXT_CONTRAST),
        tint: card,
      };
}

export function getThemeTokens(theme: ThemeDefinition): ThemeTokens {
  const { accent, background } = theme;
  const tokens = theme.tokens ?? deriveThemeTokens(theme);
  const status = STATUS_TOKENS[getThemeScheme(theme)];
  const card = fromHslTriplet(tokens.card!);
  const secondary = fromHslTriplet(tokens.secondary!);
  const statusTokens = STATUS_NAMES.flatMap((name) => {
    const { text, tint } = getStatusColors(fromHslTriplet(status[name]!), background, card);
    return [
      [
        name,
        toHslTriplet(text),
      ],
      [
        `${name}-tint`,
        toHslTriplet(tint),
      ],
    ];
  });

  return {
    ...tokens,
    ...status,
    ...Object.fromEntries(statusTokens),
    // The accent as text: once for the app's surfaces, and once for its own tint behind the active tab.
    "primary-text": toHslTriplet(ensureContrast(accent, [background, card, secondary], MINIMUM_TEXT_CONTRAST)),
    "primary-tint-text": toHslTriplet(ensureContrast(accent, [
      composite(accent, background, TINT_ALPHA),
    ], MINIMUM_TEXT_CONTRAST)),
  };
}

export function getAllThemes(customThemes: CustomTheme[]): ThemeDefinition[] {
  return [
    ...PRESET_THEMES,
    ...customThemes,
  ];
}

export function findTheme(id: string, customThemes: CustomTheme[]) {
  return getAllThemes(customThemes).find(theme => theme.id === id);
}

/** The theme to show right now, falling back to the defaults if a saved id no longer exists. */
export function resolveActiveTheme(preferences: ReadingPreferences, systemScheme: ThemeScheme): ThemeDefinition {
  const id = preferences.themeMode === "fixed"
    ? preferences.theme
    : systemScheme === "dark"
      ? preferences.darkTheme
      : preferences.lightTheme;
  const fallback = systemScheme === "dark"
    ? DEFAULT_DARK_THEME
    : DEFAULT_LIGHT_THEME;

  const theme = findTheme(id, preferences.customThemes) ?? findTheme(fallback, [])!;

  if (!preferences.accentColor)
    return theme;

  const accent = preferences.accentColor;
  return theme.tokens
    ? {
        ...theme,
        accent,
        tokens: {
          ...theme.tokens,
          ...getAccentTokens(accent, theme.background),
        },
      }
    : { ...theme, accent };
}

export interface ThemeCheck {
  accent: number;
  text: number;
}

/** Contrast of the raw picks against the background, for the builder's readouts. */
export function checkTheme(theme: Pick<ThemeDefinition, "accent" | "background" | "text">): ThemeCheck {
  return {
    accent: contrastRatio(theme.accent, theme.background),
    text: contrastRatio(theme.text, theme.background),
  };
}

export const MAX_CUSTOM_THEMES = 12;

type ThemePreferences = Pick<ReadingPreferences, "customThemes" | "darkTheme" | "lightTheme" | "theme">;

/** The theme preferences once a custom theme is deleted, with the defaults wherever it was in use. */
export function withoutTheme(preferences: ThemePreferences, id: string, systemScheme: ThemeScheme): ThemePreferences {
  const replace = (selected: string, fallback: string) => selected === id
    ? fallback
    : selected;

  return {
    customThemes: preferences.customThemes.filter(theme => theme.id !== id),
    darkTheme: replace(preferences.darkTheme, DEFAULT_DARK_THEME),
    lightTheme: replace(preferences.lightTheme, DEFAULT_LIGHT_THEME),
    theme: replace(preferences.theme, systemScheme === "dark"
      ? DEFAULT_DARK_THEME
      : DEFAULT_LIGHT_THEME),
  };
}

/**
 * Put a deleted theme back among the `current` preferences, which may have
 * moved on. A selection only returns to it while the fallback is still there.
 */
export function withThemeRestored(current: ThemePreferences, before: ThemePreferences, theme: CustomTheme): ThemePreferences {
  if (current.customThemes.length >= MAX_CUSTOM_THEMES || current.customThemes.some(item => item.id === theme.id))
    return current;

  const defaults = [DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME];
  const restore = (name: "darkTheme" | "lightTheme" | "theme") => before[name] === theme.id && defaults.includes(current[name])
    ? theme.id
    : current[name];
  const index = before.customThemes.findIndex(item => item.id === theme.id);

  return {
    customThemes: [
      ...current.customThemes.slice(0, index),
      theme,
      ...current.customThemes.slice(index),
    ],
    darkTheme: restore("darkTheme"),
    lightTheme: restore("lightTheme"),
    theme: restore("theme"),
  };
}
