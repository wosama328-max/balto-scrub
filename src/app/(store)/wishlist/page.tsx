import type { Metadata } from "next";
import { WishlistView } from "@/components/products/wishlist-view";
import { SITE } from "@/lib/constants";

export const metadata: Metadata = {
  title: "المفضلة",
  description: `المنتجات التي حفظتها من ${SITE.name}.`,
  robots: { index: false, follow: false },
};

export default function WishlistPage() {
  return (
    <div className="container-page py-10 sm:py-12">
      <header className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">المفضلة</h1>
        <p className="mt-2 text-sm text-muted">
          المنتجات اللي حليتها بالقلب — محفوظة على جهازك
        </p>
      </header>

      <WishlistView />
    </div>
  );
}
