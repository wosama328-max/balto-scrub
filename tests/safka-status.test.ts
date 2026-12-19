import { describe, expect, it } from "vitest";
import {
  buildSafkaConnectUrl,
  buildSafkaWebhookUrls,
  mapSafkaStatusToStoreStatus,
  parseSafkaOrderWebhook,
  SAFKA_ORDER_STATUS_LABELS,
} from "@/lib/safka/status";

describe("Safka order status mapping", () => {
  it("maps Safka statuses to store statuses", () => {
    expect(mapSafkaStatusToStoreStatus("pending")).toBe("pending");
    expect(mapSafkaStatusToStoreStatus("preparing")).toBe("preparing");
    expect(mapSafkaStatusToStoreStatus("printing")).toBe("preparing");
    expect(mapSafkaStatusToStoreStatus("shipped")).toBe("shipped");
    expect(mapSafkaStatusToStoreStatus("available")).toBe("delivered");
    expect(mapSafkaStatusToStoreStatus("collected")).toBe("delivered");
    expect(mapSafkaStatusToStoreStatus("declined1")).toBe("cancelled");
    expect(mapSafkaStatusToStoreStatus("declined2")).toBe("cancelled");
    expect(mapSafkaStatusToStoreStatus("returned1")).toBe("cancelled");
    expect(mapSafkaStatusToStoreStatus("returned2")).toBe("cancelled");
    expect(mapSafkaStatusToStoreStatus("skip")).toBe("shipped");
    expect(mapSafkaStatusToStoreStatus("holding")).toBeNull();
    expect(mapSafkaStatusToStoreStatus("unknown")).toBeNull();
  });

  it("has Arabic labels for all documented statuses", () => {
    for (const key of [
      "pending",
      "preparing",
      "printing",
      "shipped",
      "available",
      "collected",
      "skip",
      "holding",
      "ask_to_exchange",
      "returned_exchange",
      "ask_to_return",
      "returned1",
      "returned2",
      "declined1",
      "declined2",
    ]) {
      expect(SAFKA_ORDER_STATUS_LABELS[key]).toBeTruthy();
    }
  });
});

describe("parseSafkaOrderWebhook", () => {
  const payload = {
    event: "order.status.updated",
    order: {
      _id: "safka-order-1",
      status: "declined1",
      status_ar: "ملغي",
      previous_status: "pending",
      serial_number: "sk-123456",
      client_name: "أحمد",
      client_phone1: "01012345678",
      total: 350,
      created_at: "2026-12-19T10:00:00Z",
      updated_at: "2026-12-19T11:00:00Z",
      customer_rejection_reason: {
        key: "unable_to_reach",
        label_ar: "تعذر الوصول للعميل",
        note: "العميل لم يرد",
        type: "cancel",
      },
    },
  };

  it("parses the documented order.status.updated body", () => {
    const parsed = parseSafkaOrderWebhook(payload);
    expect(parsed).not.toBeNull();
    expect(parsed?.event).toBe("order.status.updated");
    expect(parsed?.order._id).toBe("safka-order-1");
    expect(parsed?.order.status).toBe("declined1");
    expect(parsed?.order.serial_number).toBe("sk-123456");
    expect(parsed?.order.total).toBe(350);
    expect(parsed?.order.customer_rejection_reason).toEqual({
      key: "unable_to_reach",
      label_ar: "تعذر الوصول للعميل",
      note: "العميل لم يرد",
      type: "cancel",
    });
  });

  it("fills the Arabic status label when missing", () => {
    const parsed = parseSafkaOrderWebhook({
      event: "order.status.updated",
      order: { ...payload.order, status: "shipped", status_ar: undefined },
    });
    expect(parsed?.order.status_ar).toBe("في الشحن");
  });

  it("accepts a bare order object", () => {
    const parsed = parseSafkaOrderWebhook(payload.order);
    expect(parsed?.event).toBe("order.status.updated");
    expect(parsed?.order.serial_number).toBe("sk-123456");
  });

  it("rejects malformed payloads", () => {
    expect(parseSafkaOrderWebhook(null)).toBeNull();
    expect(parseSafkaOrderWebhook([])).toBeNull();
    expect(parseSafkaOrderWebhook({ order: { status: "pending" } })).toBeNull();
    expect(parseSafkaOrderWebhook({ order: { _id: "x" } })).toBeNull();
  });
});

describe("Safka webhook / connect URL builders", () => {
  it("builds secret-protected webhook URLs", () => {
    const urls = buildSafkaWebhookUrls("https://shop.example.com/", "s3cr3t");
    expect(urls.productHook).toBe(
      "https://shop.example.com/api/safka/product-hook?secret=s3cr3t"
    );
    expect(urls.orderHook).toBe(
      "https://shop.example.com/api/safka/order-hook?secret=s3cr3t"
    );
    expect(urls.callbackAPI).toBe(
      "https://shop.example.com/api/safka/callback?secret=s3cr3t"
    );
    expect(urls.redirectUrl).toBe(
      "https://shop.example.com/admin/safka?connected=1"
    );
  });

  it("builds the Safka connect URL", () => {
    const url = new URL(
      buildSafkaConnectUrl({
        appName: "bitora",
        siteUrl: "https://shop.example.com",
        secret: "abc",
      })
    );
    expect(url.origin + url.pathname).toBe(
      "https://aff.safka-eg.com/intergations/apiSafkaKeys/connect"
    );
    expect(url.searchParams.get("name")).toBe("bitora");
    expect(url.searchParams.get("redirectUrl")).toContain("/admin/safka");
    expect(url.searchParams.get("productHook")).toContain("secret=abc");
    expect(url.searchParams.get("orderHook")).toContain("secret=abc");
    expect(url.searchParams.get("callbackAPI")).toContain("secret=abc");
  });
});
