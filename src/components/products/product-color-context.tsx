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
};

const ProductColorContext = createContext<ProductColorContextValue>({
  selectedColor: null,
  setSelectedColor: () => {},
});

/**
 * Shares the selected product color between the gallery (image
 * filtering) and the add-to-cart panel (color selector + cart image).
 */
export function ProductColorProvider({
  initialColor,
  children,
}: {
  initialColor: string | null;
  children: ReactNode;
}) {
  const [selectedColor, setSelectedColor] = useState<string | null>(
    initialColor
  );

  return (
    <ProductColorContext.Provider value={{ selectedColor, setSelectedColor }}>
      {children}
    </ProductColorContext.Provider>
  );
}

export function useProductColor(): ProductColorContextValue {
  return useContext(ProductColorContext);
}
