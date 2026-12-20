import { describe, expect, it } from "vitest";
import { AutonomoAgentOrchestrator } from "@autonomo/agents";
import { MockCommerceRepository } from "@autonomo/db";
import { createApiApp } from "../src/app.js";

describe("AutonomoOS REST API + 5 Agentes (Fases 2 y 3)", () => {
  it("hydrates full bootstrap payload including 30d cashflow forecast, 3 pending proposals and bossBrief", async () => {
    const repo = new MockCommerceRepository();
    const agents = new AutonomoAgentOrchestrator(repo, { mockMode: true });
    const app = createApiApp({ repo, agents });

    const res = await app.request("/api/bootstrap");
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      store: { name: string };
      variants: unknown[];
      proposals: Array<{ status: string }>;
      cashflowForecast: { days: unknown[]; crunchDetected: boolean };
      bossBrief: { cards: unknown[] };
    };

    expect(data.store.name).toContain("Casa Brava");
    expect(data.variants.length).toBeGreaterThanOrEqual(10);
    expect(data.proposals.filter((p) => p.status === "pending")).toHaveLength(3);
    expect(data.cashflowForecast.days).toHaveLength(30);
    expect(data.cashflowForecast.crunchDetected).toBe(true);
    expect(data.bossBrief.cards).toHaveLength(3);
  });

  it("syncs batch offline POS orders idempotently", async () => {
    const repo = new MockCommerceRepository();
    const app = createApiApp({ repo });

    const payload = {
      orders: [
        {
          idempotencyKey: "offline-pos-batch-1",
          channel: "pos",
          paymentMethod: "cash",
          items: [{ variantId: "var_flat_white", qty: 2 }],
        },
        {
          idempotencyKey: "offline-pos-batch-1", // duplicate retry in same batch!
          channel: "pos",
          paymentMethod: "cash",
          items: [{ variantId: "var_flat_white", qty: 2 }],
        },
      ],
    };

    const res = await app.request("/api/pos/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      syncedCount: number;
      results: Array<{ deduplicated: boolean }>;
    };
    expect(json.syncedCount).toBe(2);
    expect(json.results[0]!.deduplicated).toBe(false);
    expect(json.results[1]!.deduplicated).toBe(true);
  });

  it("processes Evolution API v2 webhook payload and executes 1-click proposal approval", async () => {
    const repo = new MockCommerceRepository();
    const app = createApiApp({ repo });

    const whRes = await app.request("/api/webhooks/evolution", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        event: "messages.upsert",
        data: {
          key: { remoteJid: "5491199887766@s.whatsapp.net", fromMe: false },
          pushName: "Julián Test",
          message: { conversation: "Hola, tienen Café Brasil Santos?" },
        },
      }),
    });
    expect(whRes.status).toBe(200);
    const whJson = (await whRes.json()) as { received: boolean; conversationId: string };
    expect(whJson.received).toBe(true);
    expect(whJson.conversationId).toBeTruthy();

    const approveRes = await app.request("/api/proposals/prop_combo_deadstock/decide", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision: "approve" }),
    });
    expect(approveRes.status).toBe(200);
    const approveJson = (await approveRes.json()) as { proposal: { status: string } };
    expect(approveJson.proposal.status).toBe("executed");
  });
});
