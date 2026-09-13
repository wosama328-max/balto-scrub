"use client";

import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWishlist, wishlistStore } from "@/lib/wishlist/store";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

/**
 * Heart toggle for the localStorage wishlist. Works on product cards
 * and the product details page. `floating` renders as an absolute
 * overlay on the card image; otherwise an inline bordered button.
 */
export function WishlistButton({
  productId,
  slug,
  name,
  image,
  floating = false,
}: {
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  floating?: boolean;
}) {
  const { has } = useWishlist();
  const { toast } = useToast();
  const saved = has(productId);

  function toggle() {
    wishlistStore.addItem({ productId, slug, name, image });
    toast({
      variant: saved ? "success" : "success",
      title: saved
        ? "تمت الإزالة من المفضلة"
        : "تمت الإضافة إلى المفضلة",
    });
  }

  if (floating) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toggle();
        }}
        aria-label={saved ? `إزالة ${name} من المفضلة` : `إضافة ${name} إلى المفضلة`}
        aria-pressed={saved}
        className={cn(
          "absolute top-3 end-3 z-10 grid size-9 cursor-pointer place-items-center rounded-full border bg-white/95 shadow-sm backdrop-blur transition-colors",
          saved
            ? "border-danger/30 text-danger"
            : "border-line text-muted hover:text-danger"
        )}
      >
        <Heart className={cn("size-4.5", saved && "fill-current")} aria-hidden />
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      className="w-full"
      onClick={toggle}
      aria-pressed={saved}
    >
      <Heart
        className={cn("size-4.5 shrink-0", saved && "fill-current text-danger")}
        aria-hidden
      />
      {saved ? "في المفضلة" : "أضف للمفضلة"}
    </Button>
  );
}
