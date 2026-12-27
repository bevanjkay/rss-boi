import type { ReadingPreferences } from "@rss-boi/shared";
import type { ThemeDefinition } from "../src/lib/themes";
import assert from "node:assert/strict";
import { it } from "node:test";
import { contrastRatio, hexToRgb, rgbToHex } from "../src/lib/color";
import { getThemeTokens, PRESET_THEMES, resolveActiveTheme, withoutTheme, withThemeRestored } from "../src/lib/themes";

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
      assert.ok(ratio >= 4.5, `${ratio.toFixed(2)}:1`);
    });

    it(`${label}: accent text is readable wherever it is used`, () => {
      const color = getColors(theme, accent);
      const pairs: [text: string, surface: string][] = [
        [
          "primary-text",
          color("background"),
        ],
        [
          "primary-text",
          color("card"),
        ],
        [
          "primary-text",
          color("secondary"),
        ],
        [
          "primary-tint-text",
          tint(color("primary"), color("background")),
        ],
      ];

      for (const [text, surface] of pairs) {
        const ratio = contrastRatio(color(text), surface);
        assert.ok(ratio >= 4.5, `${text}: ${ratio.toFixed(2)}:1 on ${surface}`);
      }
    });
  }

  it(`${theme.name}: status badges are readable`, () => {
    const color = getColors(theme, null);

    for (const status of ["destructive", "success", "warning"]) {
      const ratio = contrastRatio(color(status), color(`${status}-tint`));
      assert.ok(ratio >= 4.5, `${status}: ${ratio.toFixed(2)}:1`);
      assert.notEqual(color(`${status}-tint`), color("card"), `${status} badges have lost their tint`);
    }
  });
}

// Backgrounds from black to white through every hue, including the mid tones
// where neither black nor white text has much room.
const CHANNELS = [
  0,
  51,
  102,
  153,
  204,
  255,
];
const BACKGROUNDS = CHANNELS.flatMap(r => CHANNELS.flatMap(g => CHANNELS.map(b => rgbToHex({ r, g, b }))));

it("keeps text readable on any background someone picks", () => {
  const failures: string[] = [];

  for (const background of BACKGROUNDS) {
    for (const accent of [
      "#ffffff",
      "#000000",
      "#3b82f6",
      "#ffcc00",
    ]) {
      const color = getColors({
        id: "any",
        name: "Any",
        background,
        text: accent,
        accent,
      }, null);
      const pairs: [text: string, surface: string][] = [
        ...["foreground", "muted-foreground", "primary-text"].flatMap(text => ["background", "card", "secondary"].map((surface): [string, string] => [
          text,
          color(surface),
        ])),
        [
          "reading-foreground",
          color("card"),
        ],
        [
          "sidebar-foreground",
          color("sidebar"),
        ],
        [
          "sidebar-foreground",
          color("sidebar-accent"),
        ],
        [
          "sidebar-accent-foreground",
          color("sidebar-accent"),
        ],
        [
          "primary-foreground",
          color("primary"),
        ],
        [
          "primary-tint-text",
          tint(color("primary"), color("background")),
        ],
        ...["destructive", "success", "warning"].flatMap(text => ["background", "card", `${text}-tint`].map((surface): [string, string] => [
          text,
          color(surface),
        ])),
      ];

      for (const [text, surface] of pairs) {
        const ratio = contrastRatio(color(text), surface);

        if (ratio < 4.5)
          failures.push(`${background} with ${accent}: ${text} ${ratio.toFixed(2)}:1`);
      }
    }
  }

  const names = [
    ...new Set(failures.map(failure => failure.split(": ")[1]!.split(" ")[0])),
  ];
  assert.equal(failures.length, 0, `${failures.length} pairs fail (${names.join(", ")}), such as ${failures.slice(0, 3).join("; ")}`);
});

const ocean = {
  id: "custom-ocean",
  name: "Ocean",
  background: "#001122",
  text: "#ffffff",
  accent: "#33aaff",
};
const sand = {
  id: "custom-sand",
  name: "Sand",
  background: "#d9c7a0",
  text: "#2a2010",
  accent: "#a4470e",
};
const preferences = {
  customThemes: [ocean, sand],
  darkTheme: ocean.id,
  lightTheme: sand.id,
  theme: "paper",
} as ReadingPreferences;

it("deletes a theme and falls back to the defaults where it was in use", () => {
  assert.deepEqual(withoutTheme(preferences, ocean.id, "dark"), {
    customThemes: [sand],
    darkTheme: "midnight",
    lightTheme: sand.id,
    theme: "paper",
  });
});

it("puts a deleted theme back where it was", () => {
  const deleted = {
    ...preferences,
    ...withoutTheme(preferences, ocean.id, "dark"),
  };
  assert.deepEqual({
    ...deleted,
    ...withThemeRestored(deleted, preferences, ocean),
  }, preferences);
});

it("keeps what changed between deleting a theme and undoing it", () => {
  const edited = { ...sand, name: "Dune" };
  const later = {
    ...preferences,
    ...withoutTheme(preferences, ocean.id, "dark"),
    customThemes: [edited],
    darkTheme: "ink",
  };
  assert.deepEqual(withThemeRestored(later, preferences, ocean), {
    customThemes: [ocean, edited],
    darkTheme: "ink",
    lightTheme: sand.id,
    theme: "paper",
  });
});
