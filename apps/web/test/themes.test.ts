import type { ReadingPreferences } from "@rss-boi/shared";
import type { ThemeDefinition } from "../src/lib/themes";
import assert from "node:assert/strict";
import { it } from "node:test";
import { contrastRatio, hexToRgb, rgbToHex } from "../src/lib/color";
import { getThemeTokens, PRESET_THEMES, resolveActiveTheme } from "../src/lib/themes";

const ACCENTS = [
  null,
  "#3b82f6",
  "#22a559",
  "#ec4899",
  "#7c3aed",
  "#dc2626",
  "#0d9488",
  "#808080",
  "#ffee00",
  "#111827",
];

function tokenToHex(token: string) {
  const [h = 0, s = 0, l = 0] = token.split(" ").map(Number.parseFloat);
  const chroma = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (offset: number) => {
    const k = (offset + h / 30) % 12;
    return 255 * (l / 100 - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };

  return rgbToHex({
    r: channel(0),
    g: channel(8),
    b: channel(4),
  });
}

/** What a `bg-token/15` tint looks like once it is painted over `background`. */
function tint(color: string, background: string, alpha = 0.15) {
  const [top, bottom] = [
    hexToRgb(color),
    hexToRgb(background),
  ];
  const blend = (channel: "b" | "g" | "r") => top[channel] * alpha + bottom[channel] * (1 - alpha);
  return rgbToHex({
    r: blend("r"),
    g: blend("g"),
    b: blend("b"),
  });
}

function getColors(theme: ThemeDefinition, accentColor: string | null) {
  const customThemes = [
    { ...theme, id: "custom-test" },
  ] as ReadingPreferences["customThemes"];
  const isPreset = PRESET_THEMES.includes(theme);
  const active = resolveActiveTheme({
    accentColor,
    customThemes: isPreset
      ? []
      : customThemes,
    theme: isPreset ? theme.id : "custom-test",
    themeMode: "fixed",
  } as ReadingPreferences, "light");
  const tokens = getThemeTokens(active);

  return (name: string) => tokenToHex(tokens[name]!);
}

const THEMES: ThemeDefinition[] = [
  ...PRESET_THEMES,
  {
    id: "sand",
    name: "Sand",
    background: "#d9c7a0",
    text: "#2a2010",
    accent: "#a4470e",
  },
];

for (const theme of THEMES) {
  for (const accent of ACCENTS) {
    const label = `${theme.name} with ${accent ?? "its own accent"}`;

    it(`${label}: button text is readable`, () => {
      const color = getColors(theme, accent);
      const ratio = contrastRatio(color("primary-foreground"), color("primary"));
      assert.ok(ratio >= 4.45, `${ratio.toFixed(2)}:1`);
    });

    it(`${label}: accent text is readable on pages, cards and its own tint`, () => {
      const color = getColors(theme, accent);

      for (const background of [
        color("background"),
        color("card"),
        tint(color("primary"), color("background")),
      ]) {
        const ratio = contrastRatio(color("primary-text"), background);
        assert.ok(ratio >= 4.45, `${ratio.toFixed(2)}:1 on ${background}`);
      }
    });
  }

  it(`${theme.name}: status badges are readable`, () => {
    const color = getColors(theme, null);

    for (const status of ["destructive", "success", "warning"]) {
      for (const surface of ["background", "card"]) {
        const ratio = contrastRatio(color(status), tint(color(status), color(surface)));
        assert.ok(ratio >= 4.45, `${status} on ${surface}: ${ratio.toFixed(2)}:1`);
      }
    }
  });
}
