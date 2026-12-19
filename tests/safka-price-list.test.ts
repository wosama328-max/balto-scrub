import { describe, expect, it } from "vitest";
import {
  buildGovernorateFeesFromPriceList,
  findSafkaCity,
  findSafkaPriceListItem,
  matchStoreGovernorate,
  normalizeArabicName,
} from "@/lib/safka/price-list";
import type { SafkaPriceListItem } from "@/lib/safka/client";

const ITEMS: SafkaPriceListItem[] = [
  {
    _id: "gov-1",
    governorate: 1,
    price: 50,
    is_active: true,
    governorateName: "Cairo",
    governorateNameAr: "القاهرة",
    cities: [
      { id: "city-1", city_name_ar: "مدينة نصر", city_name_en: "Nasr City" },
      { id: "city-2", city_name_ar: "المعادي", city_name_en: "Maadi" },
    ],
  },
  {
    _id: "gov-2",
    governorate: 2,
    price: "60",
    is_active: true,
    governorateNameAr: "الاسكندرية",
    cities: [],
  },
  {
    _id: "gov-3",
    governorate: 3,
    price: 40,
    is_active: false,
    governorateNameAr: "الجيزة",
  },
  {
    _id: "gov-4",
    governorate: 4,
    price: "invalid",
    is_active: true,
    governorateNameAr: "أسوان",
  },
  {
    _id: "gov-5",
    governorate: 5,
    price: 999,
    is_active: true,
    governorateNameAr: "محافظة غير معروفة",
  },
];

describe("Safka price list helpers", () => {
  it("normalizes Arabic names", () => {
    expect(normalizeArabicName("الإسكندرية")).toBe(
      normalizeArabicName("الاسكندريه")
    );
    expect(normalizeArabicName("  القاهرة ")).toBe("القاهره");
  });

  it("matches Safka governorate names to store governorates", () => {
    expect(matchStoreGovernorate("القاهرة")).toBe("القاهرة");
    expect(matchStoreGovernorate("الاسكندرية")).toBe("الإسكندرية");
    expect(matchStoreGovernorate("اسوان")).toBe("أسوان");
    expect(matchStoreGovernorate("كفر الشيخ")).toBe("كفر الشيخ");
    expect(matchStoreGovernorate("غير معروف")).toBeNull();
  });

  it("converts active price list items into governorate fees", () => {
    const result = buildGovernorateFeesFromPriceList(ITEMS);
    expect(result.fees).toEqual({
      القاهرة: 50,
      "الإسكندرية": 60,
    });
    expect(result.matched).toHaveLength(2);
    expect(result.unmatched).toEqual([
      { safka: "محافظة غير معروفة", price: 999 },
    ]);
  });

  it("finds the price-list item and its city", () => {
    const item = findSafkaPriceListItem(ITEMS, "الإسكندرية");
    expect(item?._id).toBe("gov-2");

    const cairo = findSafkaPriceListItem(ITEMS, "القاهرة");
    expect(findSafkaCity(cairo, "مدينة نصر")?.id).toBe("city-1");
    expect(findSafkaCity(cairo, "nasr city")?.id).toBe("city-1");
    expect(findSafkaCity(cairo, "المعادي")?.id).toBe("city-2");
    expect(findSafkaCity(cairo, "مدينة أخرى")).toBeNull();
  });
});
