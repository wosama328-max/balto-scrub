import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildOrderTelegramMessage,
  sendOrderTelegramNotification,
} from "@/lib/telegram/send";

const ORDER_DATA = {
  orderNumber: "BT-100042",
  createdAtLabel: "13 سبتمبر 2026، 3:45 م",
  customerName: "محمد أحمد",
  phone: "01012345678",
  governorate: "القاهرة",
  city: "مدينة نصر",
  address: "شارع عباس العقاد، عمارة 12",
  notes: "اتصل قبل التوصيل",
  items: [
    {
      name: "سماعة بلوتوث <لاسلكية>",
      size: "قياسي",
      color: null,
      quantity: 2,
      unitPrice: 250,
      subtotal: 500,
    },
  ],
  subtotal: 500,
  shippingFee: 50,
  discount: 25,
  total: 525,
};

describe("buildOrderTelegramMessage", () => {
  it("includes order, customer and item details", () => {
    const message = buildOrderTelegramMessage(ORDER_DATA);
    expect(message).toContain("BT-100042");
    expect(message).toContain("محمد أحمد");
    expect(message).toContain("01012345678");
    expect(message).toContain("القاهرة");
    expect(message).toContain("سماعة بلوتوث");
    expect(message).toContain("×2");
    expect(message).toContain("500");
    expect(message).toContain("525");
  });

  it("shows shipping fee and discount lines", () => {
    const message = buildOrderTelegramMessage(ORDER_DATA);
    expect(message).toContain("الشحن");
    expect(message).toContain("50");
    expect(message).toContain("الخصم");
    expect(message).toContain("25");
  });

  it("escapes telegram HTML special characters", () => {
    const message = buildOrderTelegramMessage({
      ...ORDER_DATA,
      customerName: "<b>عميل</b> & <script>",
      notes: null,
    });
    expect(message).not.toContain("<script>");
    expect(message).toContain("&lt;b&gt;عميل&lt;/b&gt; &amp; &lt;script&gt;");
    expect(message).toContain("&lt;لاسلكية&gt;");
  });

  it("omits notes when empty", () => {
    const message = buildOrderTelegramMessage({ ...ORDER_DATA, notes: null });
    expect(message).not.toContain("ملاحظات:");
  });

  it("includes the alternate phone only when provided", () => {
    const withoutAlternate = buildOrderTelegramMessage(ORDER_DATA);
    expect(withoutAlternate).not.toContain("الهاتف البديل");

    const withAlternate = buildOrderTelegramMessage({
      ...ORDER_DATA,
      alternatePhone: "01123456789",
    });
    expect(withAlternate).toContain("الهاتف البديل");
    expect(withAlternate).toContain("01123456789");
  });
});

describe("sendOrderTelegramNotification", () => {
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  const originalChat = process.env.TELEGRAM_CHAT_ID;

  afterEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = originalToken;
    process.env.TELEGRAM_CHAT_ID = originalChat;
    vi.unstubAllGlobals();
  });

  it("skips quietly when env vars are missing", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendOrderTelegramNotification(ORDER_DATA);
    expect(result).toEqual({ ok: false, error: "missing_telegram_config" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the formatted message to the Telegram Bot API", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:abc";
    process.env.TELEGRAM_CHAT_ID = "-1001234567890";
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendOrderTelegramNotification(ORDER_DATA);
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.telegram.org/bot123:abc/sendMessage");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.chat_id).toBe("-1001234567890");
    expect(body.parse_mode).toBe("HTML");
    expect(String(body.text)).toContain("BT-100042");
  });

  it("returns an error when Telegram responds with a non-2xx status", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:abc";
    process.env.TELEGRAM_CHAT_ID = "999";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("bad request", { status: 400 }))
    );
    const result = await sendOrderTelegramNotification(ORDER_DATA);
    expect(result).toEqual({ ok: false, error: "telegram_http_400" });
  });

  it("returns an error when fetch throws", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:abc";
    process.env.TELEGRAM_CHAT_ID = "999";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );
    const result = await sendOrderTelegramNotification(ORDER_DATA);
    expect(result).toEqual({ ok: false, error: "network down" });
  });
});
