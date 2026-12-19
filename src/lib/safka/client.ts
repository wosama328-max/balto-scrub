/**
 * Safka Public API client (server-only).
 *
 * Docs: https://public-api-docs.safka-eg.com/
 * Auth: `api-safka-key` header.
 *
 * IMPORTANT: `Create Order` is intentionally NOT implemented here —
 * the store owner enters orders manually on Safka's website.
 */

export const SAFKA_API_BASE_URL = "https://api.safka-eg.com/api/v1/public";

export type SafkaProductProperty = {
  _id?: string;
  key?: string;
  value?: number | string;
  sale_price?: number | string;
  is_available?: boolean;
};

export type SafkaProductFaq = {
  _id?: string;
  question?: string;
  answer?: string;
  is_active?: boolean;
  order?: number;
};

export type SafkaProduct = {
  _id: string;
  name: string;
  barcode?: string;
  sale_price?: number | string;
  images?: string[];
  image?: string;
  description?: string;
  note?: string;
  media_url?: string;
  properties?: SafkaProductProperty[];
  is_active?: boolean;
  faqs?: SafkaProductFaq[];
  commission?: number;
};

export type SafkaProductsResponse = {
  data: SafkaProduct[];
  totalItems: number;
  pages: number;
  currentPage: number;
  itemsPerPage: number;
};

export type SafkaPriceListCity = {
  id: string;
  city_name_ar?: string;
  city_name_en?: string;
};

export type SafkaPriceListItem = {
  _id: string;
  governorate?: number;
  price: number | string;
  is_active?: boolean;
  governorateName?: string;
  governorateNameAr?: string;
  cities?: SafkaPriceListCity[];
  createdAt?: string;
};

export type SafkaPriceListResponse = {
  success?: boolean;
  itemsCount?: number;
  pages?: number;
  data: SafkaPriceListItem[];
};

export type SafkaProductResponse = {
  product: SafkaProduct;
};

export class SafkaApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "SafkaApiError";
    this.status = status;
    this.details = details;
  }
}

type RequestOptions = {
  query?: Record<string, string | number | undefined | null>;
  timeoutMs?: number;
};

function getBaseUrl(): string {
  return (
    process.env.SAFKA_API_BASE_URL?.replace(/\/+$/, "") || SAFKA_API_BASE_URL
  );
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | undefined | null>
): string {
  const url = new URL(`${getBaseUrl()}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const record = body as { errors?: unknown; message?: unknown };
    if (Array.isArray(record.errors)) {
      const messages = record.errors
        .map((entry) =>
          entry && typeof entry === "object"
            ? (entry as { msg?: unknown }).msg
            : entry
        )
        .filter((msg): msg is string => typeof msg === "string" && msg.trim().length > 0);
      if (messages.length > 0) return messages.join(" — ");
    }
    if (typeof record.message === "string" && record.message.trim()) {
      return record.message;
    }
  }
  return fallback;
}

async function safkaRequest<T>(
  apiKey: string,
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const key = apiKey.trim();
  if (!key) {
    throw new SafkaApiError("مفتاح API الخاص بصفقة غير مضبوط", 401);
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? 20_000
  );

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: "GET",
      headers: {
        "api-safka-key": key,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    const aborted =
      err instanceof Error &&
      (err.name === "AbortError" || /aborted/i.test(err.message));
    throw new SafkaApiError(
      aborted
        ? "انتهت مهلة الاتصال بصفقة — حاول مرة أخرى"
        : "تعذر الاتصال بخادم صفقة — تحقق من الاتصال بالإنترنت",
      0,
      err
    );
  } finally {
    clearTimeout(timeout);
  }

  let body: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const fallback =
      response.status === 401
        ? "مفتاح API غير صحيح أو غير موجود"
        : response.status === 403
          ? "الوصول إلى Public API غير مفعّل لهذا الحساب"
          : `فشل طلب صفقة (${response.status})`;
    throw new SafkaApiError(
      extractErrorMessage(body, fallback),
      response.status,
      body
    );
  }

  return body as T;
}

/** GET /products — paginated products visible to the marketer. */
export async function listSafkaProducts(
  apiKey: string,
  params: { page?: number; size?: number; query?: string } = {}
): Promise<SafkaProductsResponse> {
  const data = await safkaRequest<SafkaProductsResponse>(
    apiKey,
    "/products",
    {
      query: {
        page: params.page ?? 1,
        size: params.size ?? 20,
        query: params.query?.trim() || undefined,
      },
    }
  );
  return {
    data: Array.isArray(data?.data) ? data.data : [],
    totalItems: Number(data?.totalItems) || 0,
    pages: Math.max(1, Number(data?.pages) || 1),
    currentPage: Math.max(1, Number(data?.currentPage) || 1),
    itemsPerPage: Math.max(1, Number(data?.itemsPerPage) || 20),
  };
}

/** GET /product/:id */
export async function getSafkaProductById(
  apiKey: string,
  productId: string
): Promise<SafkaProduct> {
  const id = productId.trim();
  if (!id) throw new SafkaApiError("معرّف منتج صفقة مطلوب", 400);
  const data = await safkaRequest<SafkaProductResponse>(
    apiKey,
    `/product/${encodeURIComponent(id)}`
  );
  const product = data?.product;
  if (!product || typeof product._id !== "string") {
    throw new SafkaApiError("استجابة منتج صفقة غير صالحة", 502, data);
  }
  return product;
}

/** GET /product/by-barcode/:barcode */
export async function getSafkaProductByBarcode(
  apiKey: string,
  barcode: string
): Promise<SafkaProduct> {
  const code = barcode.trim();
  if (!code) throw new SafkaApiError("الباركود مطلوب", 400);
  const data = await safkaRequest<SafkaProductResponse>(
    apiKey,
    `/product/by-barcode/${encodeURIComponent(code)}`
  );
  const product = data?.product;
  if (!product || typeof product._id !== "string") {
    throw new SafkaApiError("استجابة منتج صفقة غير صالحة", 502, data);
  }
  return product;
}

/** GET /price-list — shipping governorates, cities and prices. */
export async function getSafkaPriceList(
  apiKey: string,
  params: { page?: number; size?: number; query?: string } = {}
): Promise<SafkaPriceListResponse> {
  const data = await safkaRequest<SafkaPriceListResponse>(
    apiKey,
    "/price-list",
    {
      query: {
        page: params.page ?? 1,
        size: params.size ?? 50,
        query: params.query?.trim() || undefined,
      },
    }
  );
  return {
    success: data?.success,
    itemsCount: data?.itemsCount,
    pages: Math.max(1, Number(data?.pages) || 1),
    data: Array.isArray(data?.data) ? data.data : [],
  };
}

/** Fetches every price-list page (capped for safety). */
export async function fetchAllSafkaPriceList(
  apiKey: string
): Promise<SafkaPriceListItem[]> {
  const first = await getSafkaPriceList(apiKey, { page: 1, size: 50 });
  const items = [...first.data];
  const pages = Math.min(first.pages ?? 1, 20);
  for (let page = 2; page <= pages; page += 1) {
    const next = await getSafkaPriceList(apiKey, { page, size: 50 });
    items.push(...next.data);
  }
  return items;
}
