import type { Metadata } from "next";
import { CartView } from "@/components/cart/cart-view";
import { getStoreSettings } from "@/lib/db/settings";

export const metadata: Metadata = {
  title: "سلة التسوق",
  robots: { index: false },
};

export default async function CartPage() {
  const settings = await getStoreSettings();
  return <CartView shipping={settings.shipping} />;
}
