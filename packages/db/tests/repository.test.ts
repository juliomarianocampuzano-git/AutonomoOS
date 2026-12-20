import { describe, expect, it } from "vitest";
import { MockCommerceRepository } from "../src/repository.js";

describe("MockCommerceRepository (Fase 1 verificación)", () => {
  it("loads Spanish seed with 3 pending autonomous proposals and realistic catalog", async () => {
    const repo = new MockCommerceRepository();
    const store = await repo.getStore();
    const variants = await repo.listVariants();
    const pendingProposals = await repo.listProposals("pending");

    expect(store.name).toContain("Casa Brava");
    expect(variants.length).toBeGreaterThanOrEqual(10);
    expect(pendingProposals).toHaveLength(3);
  });

  it("enforces idempotency on offline POS order sync and decrements stock atomically", async () => {
    const repo = new MockCommerceRepository();
    const before = await repo.getVariantById("var_brasil_250");
    expect(before).toBeDefined();

    const first = await repo.createOrder({
      idempotencyKey: "pos-offline-uuid-001",
      channel: "pos",
      paymentMethod: "qr",
      offlineCreated: true,
      items: [{ variantId: "var_brasil_250", qty: 2 }],
    });
    expect(first.deduplicated).toBe(false);

    // Replaying exact same offline sync key must NOT double-decrement stock
    const replay = await repo.createOrder({
      idempotencyKey: "pos-offline-uuid-001",
      channel: "pos",
      paymentMethod: "qr",
      offlineCreated: true,
      items: [{ variantId: "var_brasil_250", qty: 2 }],
    });
    expect(replay.deduplicated).toBe(true);
    expect(replay.order.id).toBe(first.order.id);

    const after = await repo.getVariantById("var_brasil_250");
    expect(after!.stockQty).toBe(before!.stockQty - 2);
  });

  it("executes real business side-effects on 1-click proposal approval (2 supplier POs)", async () => {
    const repo = new MockCommerceRepository();
    const posBefore = await repo.listPurchaseOrders();
    const approved = await repo.decideProposal("prop_reorder_critico", "approve", "Dueño Demo");
    expect(approved.status).toBe("executed");

    const posAfter = await repo.listPurchaseOrders();
    expect(posAfter.length).toBe(posBefore.length + 2);
    expect(await repo.getVariantById("var_matcha_ceremonial")).toBeDefined();
  });
});
