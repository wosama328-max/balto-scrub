import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DATA_LAYER_EVENT_NAMES,
  buildDataLayerEvent,
  buildPurchaseDataLayerEvent,
  pushDataLayer,
} from "@/lib/analytics/data-layer";

describe("dataLayer ecommerce events", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps internal event names to GA4/GTM ecommerce names", () => {
    expect(DATA_LAYER_EVENT_NAMES.view_content).toBe("view_item");
    expect(DATA_LAYER_EVENT_NAMES.add_to_cart).toBe("add_to_cart");
    expect(DATA_LAYER_EVENT_NAMES.initiate_checkout).toBe("begin_checkout");
  });

  it("builds a view_item event with a single item", () => {
    const payload = buildDataLayerEvent({
      eventType: "view_content",
      productId: "prod-1",
      productSlug: "scrub",
      value: 250,
      metadata: { productName: "اسكراب", price: 250 },
    });

    expect(payload).toEqual({
      event: "view_item",
      value: 250,
      currency: "EGP",
      ecommerce: {
        currency: "EGP",
        value: 250,
        items: [
          {
            item_id: "prod-1",
            item_name: "اسكراب",
            price: 250,
            quantity: 1,
          },
        ],
      },
    });
  });

  it("builds add_to_cart with size/color variant and unit price", () => {
    const payload = buildDataLayerEvent({
      eventType: "add_to_cart",
      productId: "prod-1",
      productSlug: "scrub",
      value: 400,
      metadata: {
        productName: "اسكراب",
        price: 250,
        quantity: 2,
        size: "M",
        color: "أخضر",
      },
    });

    expect(payload.event).toBe("add_to_cart");
    expect(payload.value).toBe(400);
    expect(payload.ecommerce?.items).toEqual([
      {
        item_id: "prod-1",
        item_name: "اسكراب",
        item_variant: "M / أخضر",
        price: 200,
        quantity: 2,
      },
    ]);
  });

  it("uses explicit metadata items for bundles and checkout", () => {
    const payload = buildDataLayerEvent({
      eventType: "initiate_checkout",
      value: 700,
      metadata: {
        items: [
          { id: "p1", name: "منتج 1", price: 300, quantity: 2, size: "L" },
          { id: "p2", name: "منتج 2", price: 100, quantity: 1 },
        ],
      },
    });

    expect(payload.event).toBe("begin_checkout");
    expect(payload.ecommerce?.items).toEqual([
      {
        item_id: "p1",
        item_name: "منتج 1",
        item_variant: "L",
        price: 300,
        quantity: 2,
      },
      {
        item_id: "p2",
        item_name: "منتج 2",
        price: 100,
        quantity: 1,
      },
    ]);
  });

  it("builds search events without ecommerce", () => {
    expect(
      buildDataLayerEvent({
        eventType: "search",
        metadata: { query: "  ساعة  " },
      })
    ).toEqual({ event: "search", search_term: "ساعة" });
  });

  it("builds purchase events with items while preserving top-level fields", () => {
    const payload = buildPurchaseDataLayerEvent({
      transactionId: "BT-100001",
      value: 550,
      items: [
        {
          item_id: "p1",
          item_name: "منتج",
          item_variant: "M / أخضر",
          price: 250,
          quantity: 2,
        },
      ],
    });

    expect(payload).toEqual({
      event: "purchase",
      transaction_id: "BT-100001",
      value: 550,
      currency: "EGP",
      ecommerce: {
        transaction_id: "BT-100001",
        value: 550,
        currency: "EGP",
        items: [
          {
            item_id: "p1",
            item_name: "منتج",
            item_variant: "M / أخضر",
            price: 250,
            quantity: 2,
          },
        ],
      },
    });
  });

  it("pushes onto an existing or new window.dataLayer", () => {
    const fakeWindow: { dataLayer?: unknown[] } = {};
    vi.stubGlobal("window", fakeWindow);

    pushDataLayer({ event: "view_item" });
    pushDataLayer({ event: "add_to_cart" });

    expect(fakeWindow.dataLayer).toEqual([
      { event: "view_item" },
      { event: "add_to_cart" },
    ]);
  });
});
