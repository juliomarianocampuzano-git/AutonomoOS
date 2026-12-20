import { describe, expect, it } from "vitest";
import { MockCommerceRepository } from "@autonomo/db";
import { AutonomoAgentOrchestrator } from "../src/orchestrator.js";

describe("AutonomoOS 5 Agents + Guardrails (Fase 3)", () => {
  it("Catalog-Agent structures messy merchant text into an Agent-Ready SKU", async () => {
    const repo = new MockCommerceRepository();
    const agents = new AutonomoAgentOrchestrator(repo, { mockMode: true });

    const res = await agents.enrichCatalogItem({
      rawInput: "Café Etiopía Yirgacheffe 250g floral jazmín costo 7.20 venta 17.50 stock 15",
    });

    expect(res.variant.sku).toBe("CAF-ETI-250");
    expect(res.variant.category).toBe("Café en grano");
    expect(res.variant.costCents).toBe(720);
    expect(res.variant.priceCents).toBe(1750);
    expect(res.variant.stockQty).toBe(15);
    expect(res.variant.agentReadyScore).toBeGreaterThanOrEqual(85);
  });

  it("Sales-Agent answers live stock automatically and escalates complaints to human handoff", async () => {
    const repo = new MockCommerceRepository();
    const agents = new AutonomoAgentOrchestrator(repo, { mockMode: true });

    // Stock question on AI-managed chat -> auto reply grounded in live stock
    const stockReply = await agents.replyToConversation({
      conversationId: "conv_sofia",
      inboundText: "¿Tienen stock de Café Brasil Santos 250g?",
    });
    expect(stockReply.replied).toBe(true);
    expect(stockReply.escalatedToHuman).toBe(false);
    expect(stockReply.replyText).toContain("44");

    // Complaint -> automatic escalation to human
    const complaintReply = await agents.replyToConversation({
      conversationId: "conv_sofia",
      inboundText: "Me llegó el paquete roto y quiero un reembolso ya",
    });
    expect(complaintReply.escalatedToHuman).toBe(true);

    const updatedConv = await repo.getConversation("conv_sofia");
    expect(updatedConv!.assigneeMode).toBe("human");

    // Guardrail: once human took over, AI stays silent!
    const followUp = await agents.replyToConversation({
      conversationId: "conv_sofia",
      inboundText: "¿Hola?",
    });
    expect(followUp.replied).toBe(false);
  });

  it("Cashflow-Agent auto-schedules high-confidence invoices and queues low-confidence ones for approval", async () => {
    const repo = new MockCommerceRepository();
    const agents = new AutonomoAgentOrchestrator(repo, { mockMode: true });

    const highConf = await agents.scanSupplierInvoice({
      rawText: "Factura #B-9910 Proveedor: Tostadores Andinos Total: $320.50 vencimiento 2026-12-28",
    });
    expect(highConf.autonomyLevel).toBe("auto_executed");
    expect(highConf.movementId).toBeTruthy();

    const lowConf = await agents.scanSupplierInvoice({
      rawText: "Ticket borroso sin monto claro proveedor varios",
    });
    expect(lowConf.autonomyLevel).toBe("pending_approval");
    expect(lowConf.proposalId).toBeTruthy();

    // Approving low-confidence invoice proposal actually schedules it in cashflow ledger
    const cfBefore = (await repo.listCashflowMovements()).length;
    await repo.decideProposal(lowConf.proposalId!, "approve");
    const cfAfter = (await repo.listCashflowMovements()).length;
    expect(cfAfter).toBe(cfBefore + 1);
  });

  it("Inventory-Agent deduplicates pending proposals and Boss-Brief-Agent outputs 3 executive cards", async () => {
    const repo = new MockCommerceRepository();
    const agents = new AutonomoAgentOrchestrator(repo, { mockMode: true });

    // Running audit when seed proposals already exist must NOT duplicate them
    const firstAudit = await agents.runInventoryAudit();
    expect(firstAudit.newProposals).toHaveLength(0);

    // Rejecting pending PO proposal allows audit to regenerate it cleanly
    await repo.decideProposal("prop_reorder_critico", "reject");
    const secondAudit = await agents.runInventoryAudit();
    expect(secondAudit.newProposals).toHaveLength(1);
    expect(secondAudit.newProposals[0]!.actionType).toBe("purchase_order");

    const brief = await agents.generateBossBrief();
    expect(brief.cards).toHaveLength(3);
    expect(brief.pendingApprovalsCount).toBe(3);
  });
});
