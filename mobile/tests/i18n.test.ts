import { describe, expect, it } from "vitest";

import {
  TRANSLATIONS,
  parseLocale,
  translate,
} from "../src/infrastructure/i18n/translations";

describe("i18n translations", () => {
  it("defines identical translation keys for English and Indonesian with no empty values", () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    const idKeys = Object.keys(TRANSLATIONS.id).sort();

    expect(idKeys).toEqual(enKeys);
    for (const key of enKeys as Array<keyof typeof TRANSLATIONS.en>) {
      expect(TRANSLATIONS.en[key].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.id[key].trim().length).toBeGreaterThan(0);
    }
  });

  it("translates static strings and interpolates parameters in both locales", () => {
    expect(translate("en", "appTitle")).toBe("NanoStreet Watchlists");
    expect(translate("id", "appTitle")).toBe("Watchlist NanoStreet");

    expect(translate("en", "doneWithCount", { count: 3 })).toBe("Done (3)");
    expect(translate("id", "doneWithCount", { count: 3 })).toBe("Selesai (3)");

    expect(
      translate("en", "addedAssetBanner", { symbol: "BRK.B", assetType: "STOCK" }),
    ).toBe("Added BRK.B (STOCK)");
    expect(
      translate("id", "addedAssetBanner", { symbol: "BRK.B", assetType: "SAHAM" }),
    ).toBe("BRK.B (SAHAM) ditambahkan");
  });

  it("validates stored locale strings safely", () => {
    expect(parseLocale("en")).toBe("en");
    expect(parseLocale("id")).toBe("id");
    expect(parseLocale("fr")).toBeNull();
    expect(parseLocale(null)).toBeNull();
  });
});
