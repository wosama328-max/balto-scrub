"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";

type ProductColorContextValue = {
  selectedColor: string | null;
  setSelectedColor: (color: string | null) => void;
  selectedSize: string | null;
  setSelectedSize: (size: string | null) => void;
};

const ProductColorContext = createContext<ProductColorContextValue>({
  selectedColor: null,
  setSelectedColor: () => {},
  selectedSize: null,
  setSelectedSize: () => {},
});

/**
 * Shares the selected product color and size between the gallery
 * (image filtering), add-to-cart panel, and bundle recommendation card.
 */
export function ProductColorProvider({
  initialColor,
  initialSize = null,
  children,
}: {
  initialColor: string | null;
  initialSize?: string | null;
  children: ReactNode;
}) {
  const [selectedColor, setSelectedColor] = useState<string | null>(
    initialColor
  );
  const [selectedSize, setSelectedSize] = useState<string | null>(initialSize);

  return (
    <ProductColorContext.Provider
      value={{ selectedColor, setSelectedColor, selectedSize, setSelectedSize }}
    >
      {children}
    </ProductColorContext.Provider>
  );
}

export function useProductColor(): ProductColorContextValue {
  return useContext(ProductColorContext);
}
