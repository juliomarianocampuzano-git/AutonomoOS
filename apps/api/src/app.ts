import {
  CreateOrderInputSchema,
  buildReorderRecommendations,
  classifyInventoryHealth,
  detectDeadStockBundles,
  projectCashflow30Days,
  type AgentProposal,
  type ProductVariant,
} from "@autonomo/commerce-core";
import type { CommerceRepository } from "@autonomo/db";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  parseEvolutionWebhook,
  sendEvolutionWhatsAppText,
  type EvolutionConfig,
} from "./adapters/evolution.js";

export interface AgentHooks {
  replyToConversation(params: {
    conversationId: string;
    inboundText: string;
    mediaType?: "text" | "audio" | "image";
  }): Promise<{
    replied: boolean;
    replyText?: string;
    escalatedToHuman: boolean;
    handoffReason?: string;
    provider: "groq" | "gemini" | "mock";
  }>;
  enrichCatalogItem(params: {
    rawInput: string;
    imageDescription?: string;
  }): Promise<{
    variant: ProductVariant;
    provider: "groq" | "gemini" | "mock";
    notes: string;
  }>;
  runInventoryAudit(): Promise<{
    newProposals: AgentProposal[];
    summary: string;
    provider: "groq" | "gemini" | "mock";
  }>;
  scanSupplierInvoice(params: {
    rawText: string;
    imageBase64?: string;
    mimeType?: string;
  }): Promise<{
    extracted: {
      vendor: string;
      invoiceNumber: string;
      amountCents: number;
      dueDate: string;
      category: string;
      confidence: number;
    };
    autonomyLevel: "auto_executed" | "pending_approval";
    movementId?: string;
    proposalId?: string;
    provider: "groq" | "gemini" | "mock";
  }>;
  generateBossBrief(): Promise<{
    headline: string;
    yesterdayRevenueCents: number;
    grossMarginPercent: number;
    pendingApprovalsCount: number;
    cards: Array<{
      id: string;
      kind: "revenue" | "approvals" | "risk";
      title: string;
      metric: string;
      detail: string;
    }>;
    provider: "groq" | "gemini" | "mock";
  }>;
}

const UpsertProductSchema = z.object({
  id: z.string().optional(),
  sku: z.string().min(2),
  barcode: z.string().optional(),
  name: z.string().min(2),
  category: z.string().min(2),
  description: z.string().default(""),
  supplierId: z.string().optional(),
  costCents: z.number().int().nonnegative(),
  priceCents: z.number().int().positive(),
  stockQty: z.number().int().nonnegative(),
  reorderPoint: z.number().int().nonnegative().optional(),
  ucpAttributes: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
});

const PosSyncBatchSchema = z.object({
  orders: z.array(CreateOrderInputSchema).min(1),
});

const CashflowCreateSchema = z.object({
  type: z.enum(["inflow", "outflow"]),
  status: z.enum(["posted", "scheduled"]),
  category: z.string().min(2),
  description: z.string().min(2),
  amountCents: z.number().int().positive(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  referenceType: z
    .enum(["order", "purchase_order", "rent", "payroll", "utility", "supplier_invoice", "manual"])
    .optional(),
});

export interface CreateApiAppOptions {
  repo: CommerceRepository;
  evolutionConfig?: EvolutionConfig;
  corsOrigin?: string;
  webhookVerifyToken?: string;
  agents?: AgentHooks;
}

function estimateDailyNetCashInflowCents(variants: ProductVariant[]): number {
  // Conservador: usa margen bruto diario del catálogo (descontando reposición variable) al 70%
  const dailyGrossMarginCents = variants.reduce((sum, v) => {
    const unitMargin = Math.max(0, v.priceCents - v.costCents);
    return sum + Math.round(v.avgDailySales * unitMargin);
  }, 0);
  return Math.max(10_000, Math.round(dailyGrossMarginCents * 0.7));
}

export function createApiApp(options: CreateApiAppOptions) {
  const { repo, evolutionConfig = {}, corsOrigin = "*", webhookVerifyToken, agents } = options;
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof SyntaxError) {
      return c.json({ error: "Cuerpo JSON malformado" }, 400);
    }
    return c.json({ error: err.message || "Error interno del servidor" }, 500);
  });

  app.use(
    "*",
    cors({
      origin: corsOrigin,
      allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "X-Webhook-Token"],
    })
  );

  app.get("/api/health", async (c) => {
    const store = await repo.getStore();
    return c.json({
      status: "ok",
      service: "autonomo-os-api",
      mode: repo.mode,
      agentsEnabled: Boolean(agents),
      store: store.name,
      timestamp: new Date().toISOString(),
    });
  });

  // Single-call PWA hydration endpoint
  app.get("/api/bootstrap", async (c) => {
    const [
      store,
      suppliers,
      variants,
      contacts,
      orders,
      conversations,
      cashflowMovements,
      purchaseOrders,
      proposals,
      auditLogs,
    ] = await Promise.all([
      repo.getStore(),
      repo.listSuppliers(),
      repo.listVariants(),
      repo.listContacts(),
      repo.listOrders(),
      repo.listConversations(),
      repo.listCashflowMovements(),
      repo.listPurchaseOrders(),
      repo.listProposals(),
      repo.listAuditLogs(25),
    ]);

    const now = new Date();
    const inventoryHealth = variants.map((v) => classifyInventoryHealth(v, now));
    const reorderRecommendations = buildReorderRecommendations(variants, suppliers, now);
    const deadStockBundles = detectDeadStockBundles(
      variants,
      store.autonomyPolicy.minMarginPercent,
      now
    );

    const avgDailySalesCents = estimateDailyNetCashInflowCents(variants);

    const cashflowForecast = projectCashflow30Days({
      startingBalanceCents: store.currentCashBalanceCents,
      movements: cashflowMovements,
      avgDailySalesCents,
      safetyBufferCents: store.autonomyPolicy.cashSafetyBufferCents,
      startDate: now,
    });

    const bossBrief = agents ? await agents.generateBossBrief() : null;

    return c.json({
      mode: repo.mode,
      store,
      suppliers,
      variants,
      inventoryHealth,
      reorderRecommendations,
      deadStockBundles,
      contacts,
      orders,
      conversations,
      cashflowMovements,
      cashflowForecast,
      purchaseOrders,
      proposals,
      auditLogs,
      bossBrief,
    });
  });

  // --- PRODUCTS / INVENTORY ---
  app.get("/api/products", async (c) => {
    const q = c.req.query("q");
    const category = c.req.query("category");
    const variants = await repo.listVariants(q, category);
    const health = variants.map((v) => classifyInventoryHealth(v));
    return c.json({ items: variants, health });
  });

  app.post("/api/products", async (c) => {
    const body = await c.req.json();
    const parsed = UpsertProductSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Datos de producto inválidos", details: parsed.error.flatten() }, 400);
    }
    const saved = await repo.upsertVariant(parsed.data);
    return c.json({ item: saved }, 201);
  });

  app.patch("/api/products/:id/stock", async (c) => {
    const id = c.req.param("id");
    const body = (await c.req.json()) as { deltaQty?: number };
    if (typeof body.deltaQty !== "number" || !Number.isInteger(body.deltaQty)) {
      return c.json({ error: "deltaQty debe ser un número entero" }, 400);
    }
    try {
      const updated = await repo.adjustStock(id, body.deltaQty);
      return c.json({ item: updated });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Error ajustando stock" }, 400);
    }
  });

  // --- ORDERS & OFFLINE POS SYNC ---
  app.get("/api/orders", async (c) => {
    const orders = await repo.listOrders();
    return c.json({ items: orders });
  });

  app.post("/api/orders", async (c) => {
    const body = await c.req.json();
    const parsed = CreateOrderInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Pedido inválido", details: parsed.error.flatten() }, 400);
    }
    try {
      const result = await repo.createOrder(parsed.data);
      return c.json(result, result.deduplicated ? 200 : 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Error creando pedido" }, 400);
    }
  });

  app.post("/api/pos/sync", async (c) => {
    const body = await c.req.json();
    const parsed = PosSyncBatchSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Lote POS inválido", details: parsed.error.flatten() }, 400);
    }

    const results: Array<{
      idempotencyKey: string;
      ok: boolean;
      deduplicated?: boolean;
      orderNumber?: string;
      totalCents?: number;
      error?: string;
    }> = [];

    for (const orderInput of parsed.data.orders) {
      try {
        const res = await repo.createOrder({
          ...orderInput,
          channel: "pos",
          offlineCreated: true,
        });
        results.push({
          idempotencyKey: orderInput.idempotencyKey,
          ok: true,
          deduplicated: res.deduplicated,
          orderNumber: res.order.orderNumber,
          totalCents: res.order.totalCents,
        });
      } catch (err) {
        results.push({
          idempotencyKey: orderInput.idempotencyKey,
          ok: false,
          error: err instanceof Error ? err.message : "Error de sincronización",
        });
      }
    }

    return c.json({
      syncedCount: results.filter((r) => r.ok).length,
      failedCount: results.filter((r) => !r.ok).length,
      results,
    });
  });

  // --- CONVERSATIONS / OMNICHANNEL INBOX & EVOLUTION WEBHOOK ---
  app.get("/api/conversations", async (c) => {
    const conversations = await repo.listConversations();
    return c.json({ items: conversations });
  });

  app.post("/api/conversations/:id/messages", async (c) => {
    const id = c.req.param("id");
    const body = (await c.req.json()) as {
      sender?: "customer" | "human";
      content?: string;
      mediaType?: "text" | "audio" | "image";
      triggerAi?: boolean;
    };
    const content = body.content?.trim();
    if (!content) {
      return c.json({ error: "El mensaje no puede estar vacío" }, 400);
    }

    const sender = body.sender === "customer" ? "customer" : "human";
    const conv = await repo.getConversation(id);
    if (!conv) return c.json({ error: "Conversación no encontrada" }, 404);

    const savedMessage = await repo.appendMessage(id, {
      sender,
      content,
      mediaType: body.mediaType ?? "text",
      transcript: body.mediaType === "audio" ? content : undefined,
    });

    // If human owner sends a message, send outbound via Evolution adapter too
    if (sender === "human") {
      await sendEvolutionWhatsAppText(evolutionConfig, {
        phone: conv.customerPhone,
        text: content,
      });
    }

    let aiResult: Awaited<ReturnType<AgentHooks["replyToConversation"]>> | null = null;
    if (sender === "customer" && body.triggerAi !== false && agents) {
      aiResult = await agents.replyToConversation({
        conversationId: id,
        inboundText: content,
        mediaType: body.mediaType ?? "text",
      });
      if (aiResult.replied && aiResult.replyText) {
        await sendEvolutionWhatsAppText(evolutionConfig, {
          phone: conv.customerPhone,
          text: aiResult.replyText,
        });
      }
    }

    const updatedConversation = await repo.getConversation(id);
    return c.json({ message: savedMessage, aiResult, conversation: updatedConversation }, 201);
  });

  app.post("/api/conversations/:id/handoff", async (c) => {
    const id = c.req.param("id");
    const body = (await c.req.json()) as { mode?: "ai" | "human"; reason?: string };
    const mode = body.mode === "ai" ? "ai" : "human";
    try {
      const updated = await repo.setConversationHandoff(id, mode, body.reason);
      return c.json({ conversation: updated });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Error de handoff" }, 404);
    }
  });

  app.post("/api/conversations/:id/resolve", async (c) => {
    const id = c.req.param("id");
    try {
      const updated = await repo.resolveConversation(id);
      return c.json({ conversation: updated });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Conversación no encontrada" }, 404);
    }
  });

  app.post("/api/webhooks/evolution", async (c) => {
    if (webhookVerifyToken) {
      const provided = c.req.header("x-webhook-token") ?? c.req.query("token");
      if (provided !== webhookVerifyToken) {
        return c.json({ error: "Token de webhook inválido" }, 401);
      }
    }
    const raw = (await c.req.json()) as Record<string, unknown>;
    const inbound = parseEvolutionWebhook(raw);
    if (!inbound) {
      return c.json({ ignored: true, reason: "Evento sin mensaje entrante de cliente" });
    }

    const conv = await repo.findOrCreateConversationByPhone({
      phone: inbound.phone,
      customerName: inbound.customerName,
      channel: inbound.channel,
    });

    await repo.appendMessage(conv.id, {
      sender: "customer",
      content: inbound.text,
      mediaType: inbound.mediaType,
      transcript: inbound.mediaType === "audio" ? inbound.text : undefined,
    });

    let aiResult: Awaited<ReturnType<AgentHooks["replyToConversation"]>> | null = null;
    if (agents) {
      aiResult = await agents.replyToConversation({
        conversationId: conv.id,
        inboundText: inbound.text,
        mediaType: inbound.mediaType,
      });
      if (aiResult.replied && aiResult.replyText) {
        await sendEvolutionWhatsAppText(evolutionConfig, {
          phone: inbound.phone,
          text: aiResult.replyText,
        });
      }
    }

    const updated = await repo.getConversation(conv.id);
    return c.json({
      received: true,
      conversationId: conv.id,
      aiResult,
      conversation: updated,
    });
  });

  // --- CASHFLOW & PURCHASE ORDERS ---
  app.get("/api/cashflow", async (c) => {
    const [store, movements, variants] = await Promise.all([
      repo.getStore(),
      repo.listCashflowMovements(),
      repo.listVariants(),
    ]);
    const forecast = projectCashflow30Days({
      startingBalanceCents: store.currentCashBalanceCents,
      movements,
      avgDailySalesCents: estimateDailyNetCashInflowCents(variants),
      safetyBufferCents: store.autonomyPolicy.cashSafetyBufferCents,
    });
    return c.json({ balanceCents: store.currentCashBalanceCents, movements, forecast });
  });

  app.post("/api/cashflow", async (c) => {
    const body = await c.req.json();
    const parsed = CashflowCreateSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Movimiento de caja inválido", details: parsed.error.flatten() }, 400);
    }
    const created = await repo.addCashflowMovement(parsed.data);
    return c.json({ movement: created }, 201);
  });

  app.get("/api/purchase-orders", async (c) => {
    const items = await repo.listPurchaseOrders();
    return c.json({ items });
  });

  // --- AUTONOMOUS PROPOSALS (1-CLICK APPROVAL CENTER) ---
  app.get("/api/proposals", async (c) => {
    const status = c.req.query("status") as AgentProposal["status"] | undefined;
    const items = await repo.listProposals(status);
    return c.json({ items });
  });

  app.post("/api/proposals/:id/decide", async (c) => {
    const id = c.req.param("id");
    const body = (await c.req.json()) as { decision?: "approve" | "reject"; actor?: string };
    if (body.decision !== "approve" && body.decision !== "reject") {
      return c.json({ error: "decision debe ser 'approve' o 'reject'" }, 400);
    }
    try {
      const updated = await repo.decideProposal(id, body.decision, body.actor);
      return c.json({ proposal: updated });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Propuesta no encontrada" }, 404);
    }
  });

  // --- AGENT ACTION ENDPOINTS (Wired in Phase 3) ---
  app.post("/api/agents/catalog/enrich", async (c) => {
    if (!agents) return c.json({ error: "Motor de agentes no inicializado" }, 503);
    const body = (await c.req.json()) as { rawInput?: string; imageDescription?: string };
    if (!body.rawInput?.trim()) {
      return c.json({ error: "rawInput es obligatorio" }, 400);
    }
    const result = await agents.enrichCatalogItem({
      rawInput: body.rawInput.trim(),
      imageDescription: body.imageDescription,
    });
    return c.json(result, 201);
  });

  app.post("/api/agents/inventory/audit", async (c) => {
    if (!agents) return c.json({ error: "Motor de agentes no inicializado" }, 503);
    const result = await agents.runInventoryAudit();
    return c.json(result);
  });

  app.post("/api/agents/cashflow/scan-invoice", async (c) => {
    if (!agents) return c.json({ error: "Motor de agentes no inicializado" }, 503);
    const body = (await c.req.json()) as {
      rawText?: string;
      imageBase64?: string;
      mimeType?: string;
    };
    if (!body.rawText?.trim() && !body.imageBase64) {
      return c.json({ error: "Envía texto de comprobante o imagen en base64" }, 400);
    }
    const result = await agents.scanSupplierInvoice({
      rawText: body.rawText?.trim() ?? "",
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
    });
    return c.json(result, 201);
  });

  app.get("/api/agents/boss-brief", async (c) => {
    if (!agents) return c.json({ error: "Motor de agentes no inicializado" }, 503);
    const brief = await agents.generateBossBrief();
    return c.json(brief);
  });

  app.post("/api/agents/cron/daily", async (c) => {
    if (!agents) return c.json({ error: "Motor de agentes no inicializado" }, 503);
    const [inventoryAudit, bossBrief] = await Promise.all([
      agents.runInventoryAudit(),
      agents.generateBossBrief(),
    ]);
    return c.json({
      executedAt: new Date().toISOString(),
      inventoryAudit,
      bossBrief,
    });
  });

  app.post("/api/demo/reset", async (c) => {
    await repo.resetDemoData();
    return c.json({ reset: true });
  });

  return app;
}
