import { describe, expect, it } from "vitest";

import {
  DARK_COLORS,
  LIGHT_COLORS,
  getThemeColors,
  parseThemeMode,
  toggleThemeMode,
} from "../src/infrastructure/theme/theme";

describe("theme infrastructure", () => {
  it("returns distinct light and dark palettes with all required state colors", () => {
    const light = getThemeColors("light");
    const dark = getThemeColors("dark");

    expect(light).toEqual(LIGHT_COLORS);
    expect(dark).toEqual(DARK_COLORS);
    expect(light.screenBg).not.toBe(dark.screenBg);
    expect(light.surfaceBg).not.toBe(dark.surfaceBg);
    expect(light.textPrimary).not.toBe(dark.textPrimary);

    // Distinct visual state colors must not collapse into each other in either theme
    for (const palette of [light, dark]) {
      expect(palette.errorBg).not.toBe(palette.warningBg);
      expect(palette.errorBg).not.toBe(palette.surfaceBg);
      expect(palette.warningBg).not.toBe(palette.surfaceBg);
      expect(palette.changeUp).not.toBe(palette.changeDown);
    }
  });

  it("toggles and validates theme mode strings safely", () => {
    expect(toggleThemeMode("light")).toBe("dark");
    expect(toggleThemeMode("dark")).toBe("light");
    expect(parseThemeMode("dark")).toBe("dark");
    expect(parseThemeMode("light")).toBe("light");
    expect(parseThemeMode("unknown")).toBeNull();
    expect(parseThemeMode(null)).toBeNull();
  });
});
