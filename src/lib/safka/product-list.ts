import type { SafkaProduct } from "@/lib/safka/client";
import { parseMoney, parseSafkaNote } from "@/lib/safka/normalize";
import type { SafkaProductListItem } from "@/lib/safka/admin-types";

/** Maps raw Safka API products to the lightweight shape the admin browser shows. */
export function toSafkaProductListItems(
  products: SafkaProduct[] | null | undefined
): SafkaProductListItem[] {
  return (products ?? [])
    .filter((product) => product && typeof product._id === "string")
    .map((product) => {
      const note = parseSafkaNote(product.note);
      const images = Array.isArray(product.images) ? product.images : [];
      const image =
        (typeof product.image === "string" && product.image.trim()) ||
        images.find(
          (entry) => typeof entry === "string" && /^https?:\/\//i.test(entry)
        ) ||
        null;
      return {
        id: product._id,
        name: String(product.name ?? product._id).slice(0, 120),
        barcode: product.barcode ? String(product.barcode).slice(0, 100) : null,
        salePrice: parseMoney(product.sale_price),
        suggestedPrice: note.suggestedPrice,
        commission: note.commission ?? parseMoney(product.commission),
        image: typeof image === "string" ? image : null,
        propertyCount: Array.isArray(product.properties)
          ? product.properties.length
          : 0,
        isActive: product.is_active !== false,
      };
    });
}
