import type { OrderRegistrationState } from "@/lib/safka/registration";

export type SafkaSimpleResult = { ok: true; message?: string } | { ok: false; error: string };

export type SafkaRegistrationActionResult =
  | {
      ok: true;
      message?: string;
      state?: OrderRegistrationState | null;
    }
  | {
      ok: false;
      error: string;
      state?: OrderRegistrationState | null;
    };

export type SafkaTestResult =
  | { ok: true; totalItems: number; sampleName: string | null; message: string }
  | { ok: false; error: string };

export type SafkaImportResult =
  | { ok: true; productId: string; slug: string; created: boolean; message: string }
  | { ok: false; error: string };

export type SafkaPriceListSyncResult =
  | { ok: true; count: number; message: string }
  | { ok: false; error: string };

export type SafkaShippingApplyResult =
  | {
      ok: true;
      feesCount: number;
      unmatchedCount: number;
      message: string;
    }
  | { ok: false; error: string };

export type SafkaProductListItem = {
  id: string;
  name: string;
  barcode: string | null;
  salePrice: number | null;
  suggestedPrice: number | null;
  commission: number | null;
  image: string | null;
  propertyCount: number;
  isActive: boolean;
};

export type SafkaProductListResult =
  | {
      ok: true;
      items: SafkaProductListItem[];
      totalItems: number;
      pages: number;
      currentPage: number;
    }
  | { ok: false; error: string };
