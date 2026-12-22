import { describe, expect, it } from "vitest";
import { GOVERNORATES } from "@/lib/constants";
import {
  GOVERNORATE_CITIES,
  getGovernorateCities,
  isValidCityForGovernorate,
} from "@/lib/locations";

describe("Egyptian governorate cities", () => {
  it("has at least one city for every governorate", () => {
    expect(Object.keys(GOVERNORATE_CITIES).sort()).toEqual(
      [...GOVERNORATES].sort()
    );
    for (const governorate of GOVERNORATES) {
      expect(
        getGovernorateCities(governorate).length,
        `missing cities for ${governorate}`
      ).toBeGreaterThan(0);
    }
  });

  it("has no duplicate cities inside a governorate", () => {
    for (const governorate of GOVERNORATES) {
      const cities = getGovernorateCities(governorate);
      expect(new Set(cities).size, `duplicate cities in ${governorate}`).toBe(
        cities.length
      );
    }
  });

  it("matches cities only to their own governorate", () => {
    expect(isValidCityForGovernorate("القاهرة", "مدينة نصر")).toBe(true);
    expect(isValidCityForGovernorate("القاهرة", "الإسكندرية")).toBe(false);
    expect(isValidCityForGovernorate("الإسكندرية", "سموحة")).toBe(true);
    expect(isValidCityForGovernorate("الإسكندرية", "مدينة نصر")).toBe(false);
    expect(isValidCityForGovernorate("  القاهرة  ", " مدينة نصر ")).toBe(true);
  });

  it("returns an empty list for empty or unknown governorates", () => {
    expect(getGovernorateCities(null)).toEqual([]);
    expect(getGovernorateCities("")).toEqual([]);
    expect(getGovernorateCities("محافظة غير معروفة")).toEqual([]);
  });
});
