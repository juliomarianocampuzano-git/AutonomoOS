import {
  calculateCartTotals,
  computeAgentReadinessScore,
  type AgentAuditLog,
  type AgentProposal,
  type CashflowMovement,
  type ChatMessage,
  type Contact,
  type Conversation,
  type CreateOrderInput,
  type Order,
  type ProductVariant,
  type PurchaseOrder,
  type Store,
  type Supplier,
} from "@autonomo/commerce-core";
import { desc, eq } from "drizzle-orm";
import { createNeonDb, type NeonDb } from "./client.js";
import * as schema from "./schema.js";
import { buildSpanishDemoSeed, type DemoSeedBundle } from "./seed-data.js";

export interface UpsertVariantInput {
  id?: string;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  description: string;
  supplierId?: string;
  costCents: number;
  priceCents: number;
  stockQty: number;
  reorderPoint?: number;
  targetCoverageDays?: number;
  minOrderQty?: number;
  avgDailySales?: number;
  ucpAttributes?: Record<string, string | number | boolean>;
}

export interface CreateCashflowInput {
  type: "inflow" | "outflow";
  status: "posted" | "scheduled";
  category: string;
  description: string;
  amountCents: number;
  dueDate: string;
  referenceType?: CashflowMovement["referenceType"];
  referenceId?: string;
  invoiceMetadata?: CashflowMovement["invoiceMetadata"];
}

export interface CommerceRepository {
  readonly mode: "mock" | "neon";
  getStore(): Promise<Store>;
  listSuppliers(): Promise<Supplier[]>;
  listVariants(search?: string, category?: string): Promise<ProductVariant[]>;
  getVariantById(id: string): Promise<ProductVariant | undefined>;
  getVariantBySku(sku: string): Promise<ProductVariant | undefined>;
  upsertVariant(input: UpsertVariantInput): Promise<ProductVariant>;
  adjustStock(variantId: string, deltaQty: number): Promise<ProductVariant>;
  listContacts(): Promise<Contact[]>;
  upsertContactByPhone(input: { name: string; phone: string; tags?: string[] }): Promise<Contact>;
  listOrders(): Promise<Order[]>;
  createOrder(input: CreateOrderInput): Promise<{ order: Order; deduplicated: boolean }>;
  listConversations(): Promise<Conversation[]>;
  getConversation(id: string): Promise<Conversation | undefined>;
  appendMessage(
    conversationId: string,
    msg: Omit<ChatMessage, "id" | "conversationId" | "createdAt"> & { createdAt?: string }
  ): Promise<ChatMessage>;
  setConversationHandoff(
    conversationId: string,
    assigneeMode: "ai" | "human",
    reason?: string
  ): Promise<Conversation>;
  resolveConversation(conversationId: string): Promise<Conversation>;
  findOrCreateConversationByPhone(params: {
    phone: string;
    customerName: string;
    channel: "whatsapp" | "instagram" | "web";
  }): Promise<Conversation>;
  listCashflowMovements(): Promise<CashflowMovement[]>;
  addCashflowMovement(input: CreateCashflowInput): Promise<CashflowMovement>;
  listPurchaseOrders(): Promise<PurchaseOrder[]>;
  createPurchaseOrder(input: Omit<PurchaseOrder, "id" | "storeId" | "createdAt">): Promise<PurchaseOrder>;
  listProposals(status?: AgentProposal["status"]): Promise<AgentProposal[]>;
  createProposal(input: Omit<AgentProposal, "id" | "storeId" | "createdAt">): Promise<AgentProposal>;
  decideProposal(
    proposalId: string,
    decision: "approve" | "reject",
    actor?: string
  ): Promise<AgentProposal>;
  listAuditLogs(limit?: number): Promise<AgentAuditLog[]>;
  addAuditLog(input: Omit<AgentAuditLog, "id" | "storeId" | "createdAt">): Promise<AgentAuditLog>;
  resetDemoData(): Promise<void>;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export interface MockStorageAdapter {
  load(): DemoSeedBundle | null;
  save(state: DemoSeedBundle): void;
}

export class MockCommerceRepository implements CommerceRepository {
  public readonly mode = "mock" as const;
  private state: DemoSeedBundle;
  private orderSeq = 1045;
  private readonly storage?: MockStorageAdapter;

  constructor(initial?: DemoSeedBundle, storage?: MockStorageAdapter) {
    this.storage = storage;
    const loaded = storage?.load();
    this.state = structuredClone(loaded ?? initial ?? buildSpanishDemoSeed());
    this.syncOrderSeq();
    if (!loaded && storage) {
      storage.save(this.state);
    }
  }

  private syncOrderSeq() {
    this.orderSeq = Math.max(1045, 1041 + this.state.orders.length + 1);
  }

  private refreshFromStorage() {
    if (!this.storage) return;
    const loaded = this.storage.load();
    if (loaded) {
      this.state = loaded;
      this.syncOrderSeq();
    }
  }

  private persist() {
    if (this.storage) {
      this.storage.save(this.state);
    }
  }

  async resetDemoData(): Promise<void> {
    this.state = structuredClone(buildSpanishDemoSeed());
    this.orderSeq = 1045;
    this.persist();
  }

  async getStore(): Promise<Store> {
    this.refreshFromStorage();
    return structuredClone(this.state.store);
  }

  async listSuppliers(): Promise<Supplier[]> {
    this.refreshFromStorage();
    return structuredClone(this.state.suppliers);
  }

  async listVariants(search?: string, category?: string): Promise<ProductVariant[]> {
    this.refreshFromStorage();
    const q = search?.trim().toLowerCase();
    const cat = category?.trim().toLowerCase();
    return structuredClone(
      this.state.variants.filter((v) => {
        if (!v.active) return false;
        if (cat && cat !== "all" && v.category.toLowerCase() !== cat) return false;
        if (!q) return true;
        return (
          v.name.toLowerCase().includes(q) ||
          v.sku.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q) ||
          (v.barcode?.toLowerCase().includes(q) ?? false)
        );
      })
    );
  }

  async getVariantById(id: string): Promise<ProductVariant | undefined> {
    this.refreshFromStorage();
    const found = this.state.variants.find((v) => v.id === id);
    return found ? structuredClone(found) : undefined;
  }

  async getVariantBySku(sku: string): Promise<ProductVariant | undefined> {
    this.refreshFromStorage();
    const normalized = sku.trim().toLowerCase();
    const found = this.state.variants.find((v) => v.sku.toLowerCase() === normalized);
    return found ? structuredClone(found) : undefined;
  }

  async upsertVariant(input: UpsertVariantInput): Promise<ProductVariant> {
    this.refreshFromStorage();
    const existingIdx = this.state.variants.findIndex(
      (v) => (input.id && v.id === input.id) || v.sku.toLowerCase() === input.sku.toLowerCase()
    );
    const base: ProductVariant =
      existingIdx >= 0
        ? {
            ...this.state.variants[existingIdx]!,
            ...input,
            ucpAttributes: input.ucpAttributes ?? this.state.variants[existingIdx]!.ucpAttributes,
          }
        : {
            id: input.id ?? makeId("var"),
            storeId: this.state.store.id,
            sku: input.sku.toUpperCase(),
            barcode: input.barcode,
            name: input.name,
            category: input.category,
            description: input.description,
            supplierId: input.supplierId ?? this.state.suppliers[0]?.id,
            costCents: input.costCents,
            priceCents: input.priceCents,
            stockQty: input.stockQty,
            reorderPoint: input.reorderPoint ?? 8,
            targetCoverageDays: input.targetCoverageDays ?? 14,
            minOrderQty: input.minOrderQty ?? 6,
            avgDailySales: input.avgDailySales ?? 1.0,
            lastSoldAt: new Date().toISOString(),
            ucpAttributes: input.ucpAttributes ?? {},
            agentReadyScore: 0,
            active: true,
          };

    base.agentReadyScore = computeAgentReadinessScore(base);

    if (existingIdx >= 0) {
      this.state.variants[existingIdx] = base;
    } else {
      this.state.variants.unshift(base);
    }
    this.persist();
    return structuredClone(base);
  }

  async adjustStock(variantId: string, deltaQty: number): Promise<ProductVariant> {
    this.refreshFromStorage();
    const found = this.state.variants.find((v) => v.id === variantId);
    if (!found) {
      throw new Error(`Producto no encontrado: ${variantId}`);
    }
    const nextQty = found.stockQty + deltaQty;
    if (nextQty < 0) {
      throw new Error(`Stock insuficiente para ${found.name} (disponible: ${found.stockQty}).`);
    }
    found.stockQty = nextQty;
    this.persist();
    return structuredClone(found);
  }

  async listContacts(): Promise<Contact[]> {
    this.refreshFromStorage();
    return structuredClone(this.state.contacts);
  }

  async upsertContactByPhone(input: { name: string; phone: string; tags?: string[] }): Promise<Contact> {
    this.refreshFromStorage();
    const existing = this.state.contacts.find((c) => c.phone === input.phone);
    if (existing) {
      existing.lastInteractionAt = new Date().toISOString();
      if (input.tags?.length) {
        existing.tags = Array.from(new Set([...existing.tags, ...input.tags]));
      }
      this.persist();
      return structuredClone(existing);
    }
    const created: Contact = {
      id: makeId("cnt"),
      storeId: this.state.store.id,
      name: input.name,
      phone: input.phone,
      pipelineStage: "lead",
      lifetimeValueCents: 0,
      ordersCount: 0,
      tags: input.tags ?? ["WhatsApp"],
      notes: "Creado automáticamente por agente omnicanal.",
      lastInteractionAt: new Date().toISOString(),
    };
    this.state.contacts.unshift(created);
    this.persist();
    return structuredClone(created);
  }

  async listOrders(): Promise<Order[]> {
    this.refreshFromStorage();
    return structuredClone(
      [...this.state.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    );
  }

  async createOrder(input: CreateOrderInput): Promise<{ order: Order; deduplicated: boolean }> {
    this.refreshFromStorage();
    const duplicate = this.state.orders.find((o) => o.idempotencyKey === input.idempotencyKey);
    if (duplicate) {
      return { order: structuredClone(duplicate), deduplicated: true };
    }

    const lineRequests: Array<{ variant: ProductVariant; qty: number }> = [];
    for (const item of input.items) {
      const variant = this.state.variants.find((v) => v.id === item.variantId);
      if (!variant) {
        throw new Error(`SKU/variante inexistente: ${item.variantId}`);
      }
      if (variant.stockQty < item.qty) {
        throw new Error(
          `Stock insuficiente para ${variant.name}. Solicitado: ${item.qty}, disponible: ${variant.stockQty}.`
        );
      }
      lineRequests.push({ variant, qty: item.qty });
    }

    const calc = calculateCartTotals(lineRequests, input.discountPercent ?? 0, this.state.store.taxRate);
    const nowIso = new Date().toISOString();

    // Atomic stock decrement in mock memory
    for (const { variant, qty } of lineRequests) {
      variant.stockQty -= qty;
      variant.lastSoldAt = nowIso;
    }

    const order: Order = {
      id: makeId("ord"),
      storeId: this.state.store.id,
      idempotencyKey: input.idempotencyKey,
      orderNumber: `CB-${this.orderSeq++}`,
      channel: input.channel,
      contactId: input.contactId,
      customerName: input.customerName ?? "Cliente Mostrador",
      paymentMethod: input.paymentMethod,
      status: "paid",
      subtotalCents: calc.subtotalCents,
      discountCents: calc.discountCents,
      taxCents: calc.taxCents,
      totalCents: calc.totalCents,
      grossMarginCents: calc.grossMarginCents,
      items: calc.items,
      createdAt: input.createdAt ?? nowIso,
      syncedAt: nowIso,
      offlineCreated: input.offlineCreated ?? false,
    };

    this.state.orders.unshift(order);

    // Update cash balance & cashflow ledger
    this.state.store.currentCashBalanceCents += order.totalCents;
    this.state.cashflowMovements.unshift({
      id: makeId("cf"),
      storeId: this.state.store.id,
      type: "inflow",
      status: "posted",
      category: `Venta ${order.channel.toUpperCase()}`,
      description: `Pedido ${order.orderNumber} (${order.customerName})`,
      amountCents: order.totalCents,
      dueDate: nowIso.slice(0, 10),
      occurredAt: nowIso,
      referenceType: "order",
      referenceId: order.id,
    });

    // Update CRM contact LTV if linked
    if (order.contactId) {
      const contact = this.state.contacts.find((c) => c.id === order.contactId);
      if (contact) {
        contact.lifetimeValueCents += order.totalCents;
        contact.ordersCount += 1;
        contact.lastInteractionAt = nowIso;
        if (contact.pipelineStage === "lead") contact.pipelineStage = "customer";
        if (contact.ordersCount >= 5) contact.pipelineStage = "vip";
      }
    }

    this.persist();
    return { order: structuredClone(order), deduplicated: false };
  }

  async listConversations(): Promise<Conversation[]> {
    this.refreshFromStorage();
    return structuredClone(
      [...this.state.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    );
  }

  async getConversation(id: string): Promise<Conversation | undefined> {
    this.refreshFromStorage();
    const found = this.state.conversations.find((c) => c.id === id);
    return found ? structuredClone(found) : undefined;
  }

  async appendMessage(
    conversationId: string,
    msg: Omit<ChatMessage, "id" | "conversationId" | "createdAt"> & { createdAt?: string }
  ): Promise<ChatMessage> {
    this.refreshFromStorage();
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) {
      throw new Error(`Conversación no encontrada: ${conversationId}`);
    }
    const created: ChatMessage = {
      id: makeId("msg"),
      conversationId,
      sender: msg.sender,
      content: msg.content,
      mediaType: msg.mediaType,
      transcript: msg.transcript,
      provider: msg.provider,
      createdAt: msg.createdAt ?? new Date().toISOString(),
    };
    conv.messages.push(created);
    conv.lastMessagePreview = msg.transcript ? `[Audio] ${msg.transcript}` : msg.content;
    conv.updatedAt = created.createdAt;
    if (msg.sender === "customer") {
      conv.unreadCount += 1;
    } else {
      conv.unreadCount = 0;
    }
    this.persist();
    return structuredClone(created);
  }

  async setConversationHandoff(
    conversationId: string,
    assigneeMode: "ai" | "human",
    reason?: string
  ): Promise<Conversation> {
    this.refreshFromStorage();
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) {
      throw new Error(`Conversación no encontrada: ${conversationId}`);
    }
    conv.assigneeMode = assigneeMode;
    conv.status = assigneeMode === "human" ? "pending_human" : "open";
    conv.handoffReason = assigneeMode === "human" ? reason ?? "Intervención humana solicitada" : undefined;
    conv.updatedAt = new Date().toISOString();
    this.persist();
    return structuredClone(conv);
  }

  async resolveConversation(conversationId: string): Promise<Conversation> {
    this.refreshFromStorage();
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) {
      throw new Error(`Conversación no encontrada: ${conversationId}`);
    }
    conv.status = "resolved";
    conv.unreadCount = 0;
    conv.updatedAt = new Date().toISOString();
    this.persist();
    return structuredClone(conv);
  }

  async findOrCreateConversationByPhone(params: {
    phone: string;
    customerName: string;
    channel: "whatsapp" | "instagram" | "web";
  }): Promise<Conversation> {
    this.refreshFromStorage();
    const existing = this.state.conversations.find((c) => c.customerPhone === params.phone);
    if (existing) {
      return structuredClone(existing);
    }
    const contact = await this.upsertContactByPhone({
      name: params.customerName,
      phone: params.phone,
      tags: [params.channel],
    });
    const conv: Conversation = {
      id: makeId("conv"),
      storeId: this.state.store.id,
      contactId: contact.id,
      customerName: contact.name,
      customerPhone: contact.phone,
      channel: params.channel,
      assigneeMode: "ai",
      status: "open",
      sentiment: "neutral",
      unreadCount: 0,
      lastMessagePreview: "",
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    this.state.conversations.unshift(conv);
    this.persist();
    return structuredClone(conv);
  }

  async listCashflowMovements(): Promise<CashflowMovement[]> {
    this.refreshFromStorage();
    return structuredClone(
      [...this.state.cashflowMovements].sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    );
  }

  async addCashflowMovement(input: CreateCashflowInput): Promise<CashflowMovement> {
    this.refreshFromStorage();
    const movement: CashflowMovement = {
      id: makeId("cf"),
      storeId: this.state.store.id,
      type: input.type,
      status: input.status,
      category: input.category,
      description: input.description,
      amountCents: input.amountCents,
      dueDate: input.dueDate,
      occurredAt: input.status === "posted" ? new Date().toISOString() : undefined,
      referenceType: input.referenceType ?? "manual",
      referenceId: input.referenceId,
      invoiceMetadata: input.invoiceMetadata,
    };
    this.state.cashflowMovements.unshift(movement);
    if (movement.status === "posted") {
      this.state.store.currentCashBalanceCents +=
        movement.type === "inflow" ? movement.amountCents : -movement.amountCents;
    }
    this.persist();
    return structuredClone(movement);
  }

  async listPurchaseOrders(): Promise<PurchaseOrder[]> {
    this.refreshFromStorage();
    return structuredClone(
      [...this.state.purchaseOrders].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    );
  }

  async createPurchaseOrder(
    input: Omit<PurchaseOrder, "id" | "storeId" | "createdAt">
  ): Promise<PurchaseOrder> {
    this.refreshFromStorage();
    const po: PurchaseOrder = {
      ...input,
      id: makeId("po"),
      storeId: this.state.store.id,
      createdAt: new Date().toISOString(),
    };
    this.state.purchaseOrders.unshift(po);
    this.persist();
    return structuredClone(po);
  }

  async listProposals(status?: AgentProposal["status"]): Promise<AgentProposal[]> {
    this.refreshFromStorage();
    const items = status
      ? this.state.proposals.filter((p) => p.status === status)
      : this.state.proposals;
    return structuredClone([...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  async createProposal(
    input: Omit<AgentProposal, "id" | "storeId" | "createdAt">
  ): Promise<AgentProposal> {
    this.refreshFromStorage();
    const proposal: AgentProposal = {
      ...input,
      id: makeId("prop"),
      storeId: this.state.store.id,
      createdAt: new Date().toISOString(),
    };
    this.state.proposals.unshift(proposal);
    this.persist();
    return structuredClone(proposal);
  }

  async decideProposal(
    proposalId: string,
    decision: "approve" | "reject",
    actor = "Dueño del comercio"
  ): Promise<AgentProposal> {
    this.refreshFromStorage();
    const proposal = this.state.proposals.find((p) => p.id === proposalId);
    if (!proposal) {
      throw new Error(`Propuesta no encontrada: ${proposalId}`);
    }
    if (proposal.status !== "pending") {
      return structuredClone(proposal);
    }

    const nowIso = new Date().toISOString();
    proposal.approvedBy = actor;

    if (decision === "reject") {
      proposal.status = "rejected";
      proposal.executionResult = "Descartada por el dueño.";
      this.persist();
      return structuredClone(proposal);
    }

    // Execute real business side-effects upon 1-click approval!
    proposal.status = "executed";
    proposal.executedAt = nowIso;

    if (proposal.actionType === "purchase_order") {
      const payload = proposal.payload as {
        supplierId?: string;
        supplierName?: string;
        totalCostCents?: number;
        leadTimeDays?: number;
        items?: PurchaseOrder["items"];
        purchaseOrders?: Array<{
          supplierId: string;
          supplierName: string;
          leadTimeDays?: number;
          totalCostCents: number;
          items: PurchaseOrder["items"];
        }>;
      };
      const ordersToCreate =
        payload.purchaseOrders && payload.purchaseOrders.length > 0
          ? payload.purchaseOrders
          : [
              {
                supplierId: payload.supplierId ?? this.state.suppliers[0]!.id,
                supplierName: payload.supplierName ?? "Proveedor asignado",
                leadTimeDays: payload.leadTimeDays ?? 3,
                totalCostCents: payload.totalCostCents ?? 0,
                items: payload.items ?? [],
              },
            ];
      const createdIds: string[] = [];
      for (const spec of ordersToCreate) {
        const expectedDate = new Date(
          Date.now() + (spec.leadTimeDays ?? 3) * 24 * 60 * 60 * 1000
        )
          .toISOString()
          .slice(0, 10);
        const po: PurchaseOrder = {
          id: makeId("po"),
          storeId: this.state.store.id,
          supplierId: spec.supplierId,
          supplierName: spec.supplierName,
          status: "approved",
          totalCostCents: spec.totalCostCents,
          expectedAt: expectedDate,
          generatedByAgent: true,
          items: spec.items,
          createdAt: nowIso,
        };
        this.state.purchaseOrders.unshift(po);
        this.state.cashflowMovements.unshift({
          id: makeId("cf"),
          storeId: this.state.store.id,
          type: "outflow",
          status: "scheduled",
          category: "Proveedores (OC aprobada)",
          description: `Orden de compra ${po.id} — ${po.supplierName}`,
          amountCents: po.totalCostCents,
          dueDate: expectedDate,
          referenceType: "purchase_order",
          referenceId: po.id,
        });
        createdIds.push(po.id);
      }
      proposal.executionResult = `${createdIds.length} orden(es) de compra aprobada(s) (${createdIds.join(", ")}) y agendada(s) en flujo de caja.`;
    } else if (proposal.actionType === "bundle_discount") {
      const payload = proposal.payload as {
        deadVariantId?: string;
        newPromoPriceCents?: number;
        discountPercent?: number;
      };
      const variant = payload.deadVariantId
        ? this.state.variants.find((v) => v.id === payload.deadVariantId)
        : undefined;
      if (variant && payload.newPromoPriceCents) {
        variant.priceCents = payload.newPromoPriceCents;
        variant.ucpAttributes = {
          ...variant.ucpAttributes,
          promoActive: true,
          promoDiscountPercent: payload.discountPercent ?? 15,
        };
      }
      proposal.executionResult = `Promoción activada en catálogo y feed MCP/UCP (${payload.discountPercent ?? 15}% OFF).`;
    } else if (proposal.actionType === "price_adjustment") {
      const payload = proposal.payload as { variantId?: string; newPriceCents?: number };
      const variant = payload.variantId
        ? this.state.variants.find((v) => v.id === payload.variantId)
        : undefined;
      if (variant && payload.newPriceCents) {
        variant.priceCents = payload.newPriceCents;
      }
      proposal.executionResult = "Precio actualizado en POS, tienda y servidor MCP.";
    } else if (proposal.actionType === "whatsapp_campaign") {
      const payload = proposal.payload as { recipientCount?: number };
      proposal.executionResult = `Campaña encolada vía adapter WhatsApp/Evolution para ${payload.recipientCount ?? 15} clientes segmentados.`;
    } else if (proposal.actionType === "cashflow_alert") {
      const payload = proposal.payload as {
        vendor?: string;
        invoiceNumber?: string;
        amountCents?: number;
        dueDate?: string;
        category?: string;
        confidence?: number;
      };
      const dueDate = payload.dueDate ?? new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      this.state.cashflowMovements.unshift({
        id: makeId("cf"),
        storeId: this.state.store.id,
        type: "outflow",
        status: "scheduled",
        category: payload.category ?? "Proveedores",
        description: `Factura #${payload.invoiceNumber ?? "S/N"} — ${payload.vendor ?? "Proveedor"} (confirmada)`,
        amountCents: Math.abs(payload.amountCents ?? Math.abs(proposal.estimatedImpactCents)),
        dueDate,
        referenceType: "supplier_invoice",
        invoiceMetadata: {
          vendor: payload.vendor,
          invoiceNumber: payload.invoiceNumber,
          confidence: payload.confidence,
          extractedBy: "mock",
        },
      });
      proposal.executionResult = `Gasto validado por humano y agendado en flujo de caja para el ${dueDate}.`;
    } else {
      proposal.executionResult = "Acción ejecutada correctamente.";
    }

    this.state.auditLogs.unshift({
      id: makeId("log"),
      storeId: this.state.store.id,
      agentName: proposal.agentName,
      action: `approved_${proposal.actionType}`,
      provider: "mock",
      model: "human-in-the-loop",
      latencyMs: 12,
      autonomyDecision: "pending_approval",
      summary: `Aprobado en 1 clic por ${actor}: ${proposal.title}`,
      createdAt: nowIso,
    });
    this.persist();

    return structuredClone(proposal);
  }

  async listAuditLogs(limit = 30): Promise<AgentAuditLog[]> {
    this.refreshFromStorage();
    return structuredClone(
      [...this.state.auditLogs]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
    );
  }

  async addAuditLog(input: Omit<AgentAuditLog, "id" | "storeId" | "createdAt">): Promise<AgentAuditLog> {
    this.refreshFromStorage();
    const log: AgentAuditLog = {
      ...input,
      id: makeId("log"),
      storeId: this.state.store.id,
      createdAt: new Date().toISOString(),
    };
    this.state.auditLogs.unshift(log);
    this.persist();
    return structuredClone(log);
  }
}

/**
 * Neon Serverless Postgres Repository (Drizzle ORM over HTTP).
 * Delegates reads/writes to Neon when DATABASE_URL is configured and AUTONOMO_MOCK_MODE !== 'true'.
 */
export class NeonCommerceRepository implements CommerceRepository {
  public readonly mode = "neon" as const;
  private readonly db: NeonDb;
  private readonly storeId: string;

  constructor(databaseUrl: string, storeId = "store_casa_brava") {
    this.db = createNeonDb(databaseUrl);
    this.storeId = storeId;
  }

  async resetDemoData(): Promise<void> {
    const seed = buildSpanishDemoSeed();
    await this.db
      .insert(schema.stores)
      .values(seed.store)
      .onConflictDoNothing();
    for (const sup of seed.suppliers) {
      await this.db.insert(schema.suppliers).values(sup).onConflictDoNothing();
    }
    for (const v of seed.variants) {
      await this.db
        .insert(schema.productVariants)
        .values({
          ...v,
          lastSoldAt: new Date(v.lastSoldAt),
        })
        .onConflictDoNothing();
    }
    for (const c of seed.contacts) {
      await this.db
        .insert(schema.contacts)
        .values({ ...c, lastInteractionAt: new Date(c.lastInteractionAt) })
        .onConflictDoNothing();
    }
    for (const cf of seed.cashflowMovements) {
      await this.db
        .insert(schema.cashflowMovements)
        .values({
          ...cf,
          occurredAt: cf.occurredAt ? new Date(cf.occurredAt) : null,
        })
        .onConflictDoNothing();
    }
    for (const prop of seed.proposals) {
      await this.db
        .insert(schema.agentProposals)
        .values({
          ...prop,
          executedAt: prop.executedAt ? new Date(prop.executedAt) : null,
          createdAt: new Date(prop.createdAt),
        })
        .onConflictDoNothing();
    }
  }

  async getStore(): Promise<Store> {
    const rows = await this.db
      .select()
      .from(schema.stores)
      .where(eq(schema.stores.id, this.storeId))
      .limit(1);
    const row = rows[0];
    if (!row) {
      throw new Error(`Tienda ${this.storeId} no encontrada en Neon. Ejecuta pnpm seed.`);
    }
    return row;
  }

  async listSuppliers(): Promise<Supplier[]> {
    return this.db
      .select()
      .from(schema.suppliers)
      .where(eq(schema.suppliers.storeId, this.storeId));
  }

  async listVariants(search?: string, category?: string): Promise<ProductVariant[]> {
    const rows = await this.db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.storeId, this.storeId));
    const q = search?.trim().toLowerCase();
    const cat = category?.trim().toLowerCase();
    return rows
      .map((r) => ({
        ...r,
        barcode: r.barcode ?? undefined,
        imageUrl: r.imageUrl ?? undefined,
        supplierId: r.supplierId ?? undefined,
        lastSoldAt: r.lastSoldAt.toISOString(),
      }))
      .filter((v) => {
        if (!v.active) return false;
        if (cat && cat !== "all" && v.category.toLowerCase() !== cat) return false;
        if (!q) return true;
        return (
          v.name.toLowerCase().includes(q) ||
          v.sku.toLowerCase().includes(q) ||
          v.description.toLowerCase().includes(q)
        );
      });
  }

  async getVariantById(id: string): Promise<ProductVariant | undefined> {
    const rows = await this.db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.id, id))
      .limit(1);
    const r = rows[0];
    if (!r) return undefined;
    return {
      ...r,
      barcode: r.barcode ?? undefined,
      imageUrl: r.imageUrl ?? undefined,
      supplierId: r.supplierId ?? undefined,
      lastSoldAt: r.lastSoldAt.toISOString(),
    };
  }

  async getVariantBySku(sku: string): Promise<ProductVariant | undefined> {
    const all = await this.listVariants(sku);
    return all.find((v) => v.sku.toLowerCase() === sku.trim().toLowerCase());
  }

  async upsertVariant(input: UpsertVariantInput): Promise<ProductVariant> {
    const id = input.id ?? makeId("var");
    const variant: ProductVariant = {
      id,
      storeId: this.storeId,
      sku: input.sku.toUpperCase(),
      barcode: input.barcode,
      name: input.name,
      category: input.category,
      description: input.description,
      supplierId: input.supplierId,
      costCents: input.costCents,
      priceCents: input.priceCents,
      stockQty: input.stockQty,
      reorderPoint: input.reorderPoint ?? 8,
      targetCoverageDays: input.targetCoverageDays ?? 14,
      minOrderQty: input.minOrderQty ?? 6,
      avgDailySales: input.avgDailySales ?? 1,
      lastSoldAt: new Date().toISOString(),
      ucpAttributes: input.ucpAttributes ?? {},
      agentReadyScore: 0,
      active: true,
    };
    variant.agentReadyScore = computeAgentReadinessScore(variant);

    await this.db
      .insert(schema.productVariants)
      .values({ ...variant, lastSoldAt: new Date(variant.lastSoldAt) })
      .onConflictDoUpdate({
        target: schema.productVariants.id,
        set: {
          name: variant.name,
          category: variant.category,
          description: variant.description,
          costCents: variant.costCents,
          priceCents: variant.priceCents,
          stockQty: variant.stockQty,
          ucpAttributes: variant.ucpAttributes,
          agentReadyScore: variant.agentReadyScore,
          updatedAt: new Date(),
        },
      });
    return variant;
  }

  async adjustStock(variantId: string, deltaQty: number): Promise<ProductVariant> {
    const current = await this.getVariantById(variantId);
    if (!current) throw new Error(`Producto no encontrado: ${variantId}`);
    const nextQty = current.stockQty + deltaQty;
    if (nextQty < 0) throw new Error(`Stock insuficiente para ${current.name}.`);
    await this.db
      .update(schema.productVariants)
      .set({ stockQty: nextQty, updatedAt: new Date() })
      .where(eq(schema.productVariants.id, variantId));
    return { ...current, stockQty: nextQty };
  }

  async listContacts(): Promise<Contact[]> {
    const rows = await this.db
      .select()
      .from(schema.contacts)
      .where(eq(schema.contacts.storeId, this.storeId));
    return rows.map((r) => ({
      ...r,
      email: r.email ?? undefined,
      pipelineStage: r.pipelineStage as Contact["pipelineStage"],
      lastInteractionAt: r.lastInteractionAt.toISOString(),
    }));
  }

  async upsertContactByPhone(input: { name: string; phone: string; tags?: string[] }): Promise<Contact> {
    const id = makeId("cnt");
    const now = new Date();
    await this.db
      .insert(schema.contacts)
      .values({
        id,
        storeId: this.storeId,
        name: input.name,
        phone: input.phone,
        pipelineStage: "lead",
        tags: input.tags ?? ["WhatsApp"],
        notes: "",
        lastInteractionAt: now,
      })
      .onConflictDoNothing();
    const list = await this.listContacts();
    return list.find((c) => c.phone === input.phone)!;
  }

  async listOrders(): Promise<Order[]> {
    const rows = await this.db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.storeId, this.storeId))
      .orderBy(desc(schema.orders.createdAt));
    const itemsRows = await this.db.select().from(schema.orderItems);
    return rows.map((o) => ({
      ...o,
      channel: o.channel as Order["channel"],
      paymentMethod: o.paymentMethod as Order["paymentMethod"],
      status: o.status as Order["status"],
      contactId: o.contactId ?? undefined,
      customerName: o.customerName ?? undefined,
      createdAt: o.createdAt.toISOString(),
      syncedAt: o.syncedAt.toISOString(),
      items: itemsRows
        .filter((i) => i.orderId === o.id)
        .map((i) => ({
          variantId: i.variantId,
          sku: i.sku,
          name: i.name,
          qty: i.qty,
          unitPriceCents: i.unitPriceCents,
          unitCostCents: i.unitCostCents,
          lineTotalCents: i.lineTotalCents,
        })),
    }));
  }

  async createOrder(input: CreateOrderInput): Promise<{ order: Order; deduplicated: boolean }> {
    const existingOrders = await this.listOrders();
    const dup = existingOrders.find((o) => o.idempotencyKey === input.idempotencyKey);
    if (dup) return { order: dup, deduplicated: true };

    const store = await this.getStore();
    const lineRequests: Array<{ variant: ProductVariant; qty: number }> = [];
    for (const item of input.items) {
      const variant = await this.getVariantById(item.variantId);
      if (!variant) throw new Error(`Variante no encontrada: ${item.variantId}`);
      if (variant.stockQty < item.qty) {
        throw new Error(`Stock insuficiente para ${variant.name}.`);
      }
      lineRequests.push({ variant, qty: item.qty });
    }
    const calc = calculateCartTotals(lineRequests, input.discountPercent ?? 0, store.taxRate);
    const id = makeId("ord");
    const orderNumber = `CB-${1045 + existingOrders.length}`;
    const now = new Date();

    await this.db.insert(schema.orders).values({
      id,
      storeId: this.storeId,
      idempotencyKey: input.idempotencyKey,
      orderNumber,
      channel: input.channel,
      contactId: input.contactId ?? null,
      customerName: input.customerName ?? "Cliente Mostrador",
      paymentMethod: input.paymentMethod,
      status: "paid",
      subtotalCents: calc.subtotalCents,
      discountCents: calc.discountCents,
      taxCents: calc.taxCents,
      totalCents: calc.totalCents,
      grossMarginCents: calc.grossMarginCents,
      offlineCreated: input.offlineCreated ?? false,
      createdAt: input.createdAt ? new Date(input.createdAt) : now,
      syncedAt: now,
    });

    for (const item of calc.items) {
      await this.db.insert(schema.orderItems).values({
        id: makeId("oi"),
        orderId: id,
        ...item,
      });
      await this.adjustStock(item.variantId, -item.qty);
    }

    await this.addCashflowMovement({
      type: "inflow",
      status: "posted",
      category: `Venta ${input.channel.toUpperCase()}`,
      description: `Pedido ${orderNumber}`,
      amountCents: calc.totalCents,
      dueDate: now.toISOString().slice(0, 10),
      referenceType: "order",
      referenceId: id,
    });

    const created: Order = {
      id,
      storeId: this.storeId,
      idempotencyKey: input.idempotencyKey,
      orderNumber,
      channel: input.channel,
      contactId: input.contactId,
      customerName: input.customerName ?? "Cliente Mostrador",
      paymentMethod: input.paymentMethod,
      status: "paid",
      subtotalCents: calc.subtotalCents,
      discountCents: calc.discountCents,
      taxCents: calc.taxCents,
      totalCents: calc.totalCents,
      grossMarginCents: calc.grossMarginCents,
      items: calc.items,
      createdAt: now.toISOString(),
      syncedAt: now.toISOString(),
      offlineCreated: input.offlineCreated ?? false,
    };
    return { order: created, deduplicated: false };
  }

  async listConversations(): Promise<Conversation[]> {
    const convs = await this.db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.storeId, this.storeId))
      .orderBy(desc(schema.conversations.updatedAt));
    const contacts = await this.listContacts();
    const msgs = await this.db.select().from(schema.messages);
    return convs.map((c) => {
      const contact = contacts.find((ct) => ct.id === c.contactId);
      return {
        id: c.id,
        storeId: c.storeId,
        contactId: c.contactId,
        customerName: contact?.name ?? "Cliente",
        customerPhone: contact?.phone ?? "",
        channel: c.channel as Conversation["channel"],
        assigneeMode: c.assigneeMode as Conversation["assigneeMode"],
        status: c.status as Conversation["status"],
        handoffReason: c.handoffReason ?? undefined,
        sentiment: c.sentiment as Conversation["sentiment"],
        unreadCount: c.unreadCount,
        lastMessagePreview: c.lastMessagePreview,
        updatedAt: c.updatedAt.toISOString(),
        messages: msgs
          .filter((m) => m.conversationId === c.id)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((m) => ({
            id: m.id,
            conversationId: m.conversationId,
            sender: m.sender as ChatMessage["sender"],
            content: m.content,
            mediaType: m.mediaType as ChatMessage["mediaType"],
            transcript: m.transcript ?? undefined,
            provider: (m.provider as ChatMessage["provider"]) ?? undefined,
            createdAt: m.createdAt.toISOString(),
          })),
      };
    });
  }

  async getConversation(id: string): Promise<Conversation | undefined> {
    const all = await this.listConversations();
    return all.find((c) => c.id === id);
  }

  async appendMessage(
    conversationId: string,
    msg: Omit<ChatMessage, "id" | "conversationId" | "createdAt"> & { createdAt?: string }
  ): Promise<ChatMessage> {
    const id = makeId("msg");
    const createdAt = msg.createdAt ? new Date(msg.createdAt) : new Date();
    await this.db.insert(schema.messages).values({
      id,
      conversationId,
      sender: msg.sender,
      content: msg.content,
      mediaType: msg.mediaType,
      transcript: msg.transcript ?? null,
      provider: msg.provider ?? null,
      createdAt,
    });
    await this.db
      .update(schema.conversations)
      .set({ lastMessagePreview: msg.transcript ?? msg.content, updatedAt: createdAt })
      .where(eq(schema.conversations.id, conversationId));
    return {
      id,
      conversationId,
      sender: msg.sender,
      content: msg.content,
      mediaType: msg.mediaType,
      transcript: msg.transcript,
      provider: msg.provider,
      createdAt: createdAt.toISOString(),
    };
  }

  async setConversationHandoff(
    conversationId: string,
    assigneeMode: "ai" | "human",
    reason?: string
  ): Promise<Conversation> {
    await this.db
      .update(schema.conversations)
      .set({
        assigneeMode,
        status: assigneeMode === "human" ? "pending_human" : "open",
        handoffReason: assigneeMode === "human" ? reason ?? "Escalado a humano" : null,
        updatedAt: new Date(),
      })
      .where(eq(schema.conversations.id, conversationId));
    return (await this.getConversation(conversationId))!;
  }

  async resolveConversation(conversationId: string): Promise<Conversation> {
    await this.db
      .update(schema.conversations)
      .set({ status: "resolved", unreadCount: 0, updatedAt: new Date() })
      .where(eq(schema.conversations.id, conversationId));
    return (await this.getConversation(conversationId))!;
  }

  async findOrCreateConversationByPhone(params: {
    phone: string;
    customerName: string;
    channel: "whatsapp" | "instagram" | "web";
  }): Promise<Conversation> {
    const convs = await this.listConversations();
    const existing = convs.find((c) => c.customerPhone === params.phone);
    if (existing) return existing;
    const contact = await this.upsertContactByPhone({
      name: params.customerName,
      phone: params.phone,
    });
    const id = makeId("conv");
    await this.db.insert(schema.conversations).values({
      id,
      storeId: this.storeId,
      contactId: contact.id,
      channel: params.channel,
      assigneeMode: "ai",
      status: "open",
      sentiment: "neutral",
      unreadCount: 0,
      lastMessagePreview: "",
      updatedAt: new Date(),
    });
    return (await this.getConversation(id))!;
  }

  async listCashflowMovements(): Promise<CashflowMovement[]> {
    const rows = await this.db
      .select()
      .from(schema.cashflowMovements)
      .where(eq(schema.cashflowMovements.storeId, this.storeId));
    return rows.map((r) => ({
      ...r,
      type: r.type as CashflowMovement["type"],
      status: r.status as CashflowMovement["status"],
      occurredAt: r.occurredAt?.toISOString(),
      referenceType: (r.referenceType as CashflowMovement["referenceType"]) ?? undefined,
      referenceId: r.referenceId ?? undefined,
      invoiceMetadata: r.invoiceMetadata ?? undefined,
    }));
  }

  async addCashflowMovement(input: CreateCashflowInput): Promise<CashflowMovement> {
    const id = makeId("cf");
    const now = new Date();
    await this.db.insert(schema.cashflowMovements).values({
      id,
      storeId: this.storeId,
      type: input.type,
      status: input.status,
      category: input.category,
      description: input.description,
      amountCents: input.amountCents,
      dueDate: input.dueDate,
      occurredAt: input.status === "posted" ? now : null,
      referenceType: input.referenceType ?? "manual",
      referenceId: input.referenceId ?? null,
      invoiceMetadata: input.invoiceMetadata ?? null,
    });
    if (input.status === "posted") {
      const store = await this.getStore();
      const nextBalance =
        store.currentCashBalanceCents + (input.type === "inflow" ? input.amountCents : -input.amountCents);
      await this.db
        .update(schema.stores)
        .set({ currentCashBalanceCents: nextBalance })
        .where(eq(schema.stores.id, this.storeId));
    }
    return {
      id,
      storeId: this.storeId,
      ...input,
      occurredAt: input.status === "posted" ? now.toISOString() : undefined,
    };
  }

  async listPurchaseOrders(): Promise<PurchaseOrder[]> {
    const rows = await this.db
      .select()
      .from(schema.purchaseOrders)
      .where(eq(schema.purchaseOrders.storeId, this.storeId))
      .orderBy(desc(schema.purchaseOrders.createdAt));
    return rows.map((r) => ({
      ...r,
      status: r.status as PurchaseOrder["status"],
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async createPurchaseOrder(
    input: Omit<PurchaseOrder, "id" | "storeId" | "createdAt">
  ): Promise<PurchaseOrder> {
    const id = makeId("po");
    const now = new Date();
    await this.db.insert(schema.purchaseOrders).values({
      id,
      storeId: this.storeId,
      ...input,
      createdAt: now,
    });
    return { ...input, id, storeId: this.storeId, createdAt: now.toISOString() };
  }

  async listProposals(status?: AgentProposal["status"]): Promise<AgentProposal[]> {
    const rows = await this.db
      .select()
      .from(schema.agentProposals)
      .where(eq(schema.agentProposals.storeId, this.storeId))
      .orderBy(desc(schema.agentProposals.createdAt));
    return rows
      .filter((r) => (!status ? true : r.status === status))
      .map((r) => ({
        ...r,
        agentName: r.agentName as AgentProposal["agentName"],
        actionType: r.actionType as AgentProposal["actionType"],
        riskLevel: r.riskLevel as AgentProposal["riskLevel"],
        autonomyLevel: r.autonomyLevel as AgentProposal["autonomyLevel"],
        status: r.status as AgentProposal["status"],
        approvedBy: r.approvedBy ?? undefined,
        executedAt: r.executedAt?.toISOString(),
        executionResult: r.executionResult ?? undefined,
        createdAt: r.createdAt.toISOString(),
      }));
  }

  async createProposal(
    input: Omit<AgentProposal, "id" | "storeId" | "createdAt">
  ): Promise<AgentProposal> {
    const id = makeId("prop");
    const now = new Date();
    await this.db.insert(schema.agentProposals).values({
      id,
      storeId: this.storeId,
      ...input,
      executedAt: input.executedAt ? new Date(input.executedAt) : null,
      createdAt: now,
    });
    return { ...input, id, storeId: this.storeId, createdAt: now.toISOString() };
  }

  async decideProposal(
    proposalId: string,
    decision: "approve" | "reject",
    actor = "Dueño del comercio"
  ): Promise<AgentProposal> {
    const list = await this.listProposals();
    const proposal = list.find((p) => p.id === proposalId);
    if (!proposal) throw new Error(`Propuesta no encontrada: ${proposalId}`);
    if (proposal.status !== "pending") return proposal;

    const status = decision === "approve" ? "executed" : "rejected";
    let executionResult = "Descartada por el dueño.";

    if (decision === "approve") {
      if (proposal.actionType === "purchase_order") {
        const payload = proposal.payload as {
          supplierId?: string;
          supplierName?: string;
          totalCostCents?: number;
          leadTimeDays?: number;
          items?: PurchaseOrder["items"];
          purchaseOrders?: Array<{
            supplierId: string;
            supplierName: string;
            leadTimeDays?: number;
            totalCostCents: number;
            items: PurchaseOrder["items"];
          }>;
        };
        const specs = payload.purchaseOrders?.length
          ? payload.purchaseOrders
          : [
              {
                supplierId: payload.supplierId ?? "sup_tostadores",
                supplierName: payload.supplierName ?? "Proveedor asignado",
                leadTimeDays: payload.leadTimeDays ?? 3,
                totalCostCents: payload.totalCostCents ?? 0,
                items: payload.items ?? [],
              },
            ];
        const createdIds: string[] = [];
        for (const spec of specs) {
          const expectedAt = new Date(Date.now() + (spec.leadTimeDays ?? 3) * 86400000)
            .toISOString()
            .slice(0, 10);
          const po = await this.createPurchaseOrder({
            supplierId: spec.supplierId,
            supplierName: spec.supplierName,
            status: "approved",
            totalCostCents: spec.totalCostCents,
            expectedAt,
            generatedByAgent: true,
            items: spec.items,
          });
          await this.addCashflowMovement({
            type: "outflow",
            status: "scheduled",
            category: "Proveedores (OC aprobada)",
            description: `Orden de compra ${po.id} — ${po.supplierName}`,
            amountCents: po.totalCostCents,
            dueDate: expectedAt,
            referenceType: "purchase_order",
            referenceId: po.id,
          });
          createdIds.push(po.id);
        }
        executionResult = `${createdIds.length} orden(es) de compra aprobada(s) (${createdIds.join(", ")}) en Neon Postgres.`;
      } else if (proposal.actionType === "bundle_discount") {
        const payload = proposal.payload as { deadVariantId?: string; newPromoPriceCents?: number; discountPercent?: number };
        if (payload.deadVariantId && payload.newPromoPriceCents) {
          const v = await this.getVariantById(payload.deadVariantId);
          if (v) {
            await this.upsertVariant({
              ...v,
              priceCents: payload.newPromoPriceCents,
              ucpAttributes: { ...v.ucpAttributes, promoActive: true, promoDiscountPercent: payload.discountPercent ?? 15 },
            });
          }
        }
        executionResult = `Promoción activada en catálogo Neon + MCP (${payload.discountPercent ?? 15}% OFF).`;
      } else if (proposal.actionType === "cashflow_alert") {
        const payload = proposal.payload as {
          vendor?: string;
          invoiceNumber?: string;
          amountCents?: number;
          dueDate?: string;
          category?: string;
        };
        const dueDate = payload.dueDate ?? new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
        await this.addCashflowMovement({
          type: "outflow",
          status: "scheduled",
          category: payload.category ?? "Proveedores",
          description: `Factura #${payload.invoiceNumber ?? "S/N"} — ${payload.vendor ?? "Proveedor"} (confirmada)`,
          amountCents: Math.abs(payload.amountCents ?? Math.abs(proposal.estimatedImpactCents)),
          dueDate,
          referenceType: "supplier_invoice",
        });
        executionResult = `Gasto confirmado y agendado en Neon Postgres para el ${dueDate}.`;
      } else {
        executionResult = "Propuesta aprobada y ejecutada en Neon Postgres.";
      }

      await this.addAuditLog({
        agentName: proposal.agentName,
        action: `approved_${proposal.actionType}`,
        provider: "mock",
        model: "human-in-the-loop",
        latencyMs: 25,
        autonomyDecision: "pending_approval",
        summary: `Aprobado en 1 clic por ${actor}: ${proposal.title}`,
      });
    }

    await this.db
      .update(schema.agentProposals)
      .set({
        status,
        approvedBy: actor,
        executedAt: decision === "approve" ? new Date() : null,
        executionResult,
      })
      .where(eq(schema.agentProposals.id, proposalId));

    return {
      ...proposal,
      status,
      approvedBy: actor,
      executedAt: decision === "approve" ? new Date().toISOString() : undefined,
      executionResult,
    };
  }

  async listAuditLogs(limit = 30): Promise<AgentAuditLog[]> {
    const rows = await this.db
      .select()
      .from(schema.agentAuditLogs)
      .where(eq(schema.agentAuditLogs.storeId, this.storeId))
      .orderBy(desc(schema.agentAuditLogs.createdAt))
      .limit(limit);
    return rows.map((r) => ({
      ...r,
      provider: r.provider as AgentAuditLog["provider"],
      autonomyDecision: r.autonomyDecision as AgentAuditLog["autonomyDecision"],
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async addAuditLog(input: Omit<AgentAuditLog, "id" | "storeId" | "createdAt">): Promise<AgentAuditLog> {
    const id = makeId("log");
    const now = new Date();
    await this.db.insert(schema.agentAuditLogs).values({
      id,
      storeId: this.storeId,
      ...input,
      createdAt: now,
    });
    return { ...input, id, storeId: this.storeId, createdAt: now.toISOString() };
  }
}

export function createCommerceRepository(
  env: {
    DATABASE_URL?: string;
    AUTONOMO_MOCK_MODE?: string;
    STORE_ID?: string;
  },
  storageAdapter?: MockStorageAdapter
): CommerceRepository {
  const forceMock = env.AUTONOMO_MOCK_MODE !== "false";
  if (!forceMock && env.DATABASE_URL && env.DATABASE_URL.startsWith("postgres")) {
    return new NeonCommerceRepository(env.DATABASE_URL, env.STORE_ID ?? "store_casa_brava");
  }
  return new MockCommerceRepository(undefined, storageAdapter);
}
