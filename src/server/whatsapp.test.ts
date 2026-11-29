import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { replyEvents, sendWhatsAppTemplate, sendWhatsAppText, statusEvents, templateLanguage, validWebhookSignature, whatsAppConfig } from "./whatsapp";

const env = { WHATSAPP_ACCESS_TOKEN: "token-abc", WHATSAPP_PHONE_NUMBER_ID: "1234567890" } as unknown as NodeJS.ProcessEnv;

describe("WhatsApp Cloud API client", () => {
  it("is off until the token and number id are set, with safe defaults", () => {
    expect(whatsAppConfig({} as NodeJS.ProcessEnv)).toBeNull();
    expect(whatsAppConfig({ ...env, WHATSAPP_PHONE_NUMBER_ID: "+213 555" } as NodeJS.ProcessEnv)).toBeNull();
    const config = whatsAppConfig(env)!;
    expect(config).toMatchObject({ version: "v26.0", template: "rappel_rendez_vous", languages: ["fr", "ar", "en"] });
    expect(templateLanguage(config, "ar")).toBe("ar");
    expect(templateLanguage({ ...config, languages: ["fr"] }, "ar")).toBe("fr");
  });

  it("sends an approved template with the variables in order", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ messaging_product: "whatsapp", messages: [{ id: "wamid.ABC" }] }));
    const result = await sendWhatsAppTemplate(whatsAppConfig(env)!, { toE164: "+213661000001", language: "fr", params: ["Karim", "Cabinet", "mardi 25/11/2026", "10:00", "0661 00 00 00"] }, fetchImpl as unknown as typeof fetch);
    expect(result).toEqual({ ok: true, providerMessageId: "wamid.ABC" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v26.0/1234567890/messages");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-abc");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ messaging_product: "whatsapp", to: "213661000001", type: "template", template: { name: "rappel_rendez_vous", language: { code: "fr" } } });
    expect(body.template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Karim", "Cabinet", "mardi 25/11/2026", "10:00", "0661 00 00 00"]);
  });

  it("adds reply buttons only when the template and outbound message enable them", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ messages: [{ id: "wamid.buttons" }] }));
    const outboundId = "123e4567-e89b-42d3-a456-426614174000";
    await sendWhatsAppTemplate(
      { ...whatsAppConfig(env)!, replyButtons: true },
      { toE164: "+213661000001", language: "fr", params: ["Karim"], outboundId },
      fetchImpl as unknown as typeof fetch,
    );
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.template.components.slice(1)).toEqual([
      { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: `confirm:${outboundId}` }] },
      { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: `cancel:${outboundId}` }] },
      { type: "button", sub_type: "quick_reply", index: "2", parameters: [{ type: "payload", payload: `change:${outboundId}` }] },
    ]);
  });

  it("sends a free-form staff response as a text message", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ messages: [{ id: "wamid.staff" }] }));
    expect(await sendWhatsAppText(whatsAppConfig(env)!, { toE164: "+213661000001", body: "  Nous vous appelons à 15 h.  " }, fetchImpl as unknown as typeof fetch))
      .toEqual({ ok: true, providerMessageId: "wamid.staff" });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      messaging_product: "whatsapp", recipient_type: "individual", to: "213661000001", type: "text",
      text: { preview_url: false, body: "Nous vous appelons à 15 h." },
    });
  });

  it("tells retryable failures from final ones and never calls out for bad input", async () => {
    const config = whatsAppConfig(env)!;
    const call = (status: number, body: unknown) => sendWhatsAppTemplate(config, { toE164: "+213661000001", language: "fr", params: ["a"] }, (async () => Response.json(body, { status })) as unknown as typeof fetch);
    expect(await call(400, { error: { code: 131026, message: "Message undeliverable" } })).toMatchObject({ ok: false, code: "131026", retryable: false });
    expect(await call(429, { error: { code: 130429, message: "Rate limit" } })).toMatchObject({ ok: false, retryable: true });
    expect(await call(503, null)).toMatchObject({ ok: false, code: "503", retryable: true });
    const network = await sendWhatsAppTemplate(config, { toE164: "+213661000001", language: "fr", params: ["a"] }, (async () => { throw new Error("down"); }) as unknown as typeof fetch);
    expect(network).toMatchObject({ ok: false, code: "network", retryable: true });
    const never = vi.fn();
    expect(await sendWhatsAppTemplate(config, { toE164: "+12", language: "fr", params: ["a"] }, never as unknown as typeof fetch)).toMatchObject({ code: "invalid_number" });
    expect(await sendWhatsAppTemplate(config, { toE164: "+213661000001", language: "fr", params: [" "] }, never as unknown as typeof fetch)).toMatchObject({ code: "empty_parameter" });
    expect(never).not.toHaveBeenCalled();
  });

  it("checks the webhook signature on the raw body and reads delivery receipts", () => {
    const raw = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ changes: [{ field: "messages", value: { statuses: [
        { id: "wamid.1", status: "delivered", timestamp: "1795400000" },
        { id: "wamid.2", status: "failed", timestamp: "1795400100", errors: [{ code: 131026, title: "Message undeliverable" }] },
      ] } }] }],
    });
    const header = `sha256=${createHmac("sha256", "app-secret").update(raw).digest("hex")}`;
    expect(validWebhookSignature(raw, header, "app-secret")).toBe(true);
    expect(validWebhookSignature(`${raw} `, header, "app-secret")).toBe(false);
    expect(validWebhookSignature(raw, header, undefined)).toBe(false);
    expect(validWebhookSignature(raw, "sha256=00", "app-secret")).toBe(false);
    expect(statusEvents(JSON.parse(raw))).toEqual([
      { providerMessageId: "wamid.1", status: "delivered", at: new Date(1795400000 * 1000), errorCode: null, errorTitle: null },
      { providerMessageId: "wamid.2", status: "failed", at: new Date(1795400100 * 1000), errorCode: "131026", errorTitle: "Message undeliverable" },
    ]);
    expect(statusEvents({ nonsense: true })).toEqual([]);
  });

  it("reads button, free-text and STOP replies while ignoring test or malformed payloads", () => {
    const outboundId = "123e4567-e89b-42d3-a456-426614174000";
    const payload = { entry: [{ changes: [{ value: { messages: [
      { id: "wamid.confirm", from: "213661000001", timestamp: "1795400000", type: "button", context: { id: "wamid.out" }, button: { payload: `confirm:${outboundId}` } },
      { id: "wamid.stop", from: "213661000001", timestamp: "1795400001", type: "text", text: { body: " ARRÊT " } },
      { id: "wamid.text", from: "213661000001", timestamp: "1795400002", type: "text", text: { body: "Je préfère 15 h" } },
      { id: "wamid.test", from: "213661000001", type: "button", button: { payload: "test" } },
      { id: "wamid.bad-uuid", from: "213661000001", type: "button", button: { payload: "confirm:------------------------------------" } },
      { id: "wamid.bad-phone", from: "+213", type: "text", text: { body: "STOP" } },
    ] } }] }] };
    expect(replyEvents(payload)).toEqual([
      { providerMessageId: "wamid.confirm", fromE164: "+213661000001", kind: "confirm", outboundId, contextId: "wamid.out", body: null, receivedAt: new Date(1795400000 * 1000) },
      { providerMessageId: "wamid.stop", fromE164: "+213661000001", kind: "stop", outboundId: null, contextId: null, body: null, receivedAt: new Date(1795400001 * 1000) },
      { providerMessageId: "wamid.text", fromE164: "+213661000001", kind: "text", outboundId: null, contextId: null, body: "Je préfère 15 h", receivedAt: new Date(1795400002 * 1000) },
    ]);
  });
});
