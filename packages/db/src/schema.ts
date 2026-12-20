import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";
import type { AutonomyPolicy } from "@autonomo/commerce-core";

// 1. Tienda / Merchant of Record (Medusa + UCP Policies)
export const stores = pgTable("stores", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  tagline: text("tagline").notNull().default(""),
  currency: text("currency").notNull().default("USD"),
  locale: text("locale").notNull().default("es-AR"),
  timezone: text("timezone").notNull().default("America/Argentina/Buenos_Aires"),
  taxRate: doublePrecision("tax_rate").notNull().default(0.21),
  whatsappPhone: text("whatsapp_phone").notNull().default(""),
  address: text("address").notNull().default(""),
  openingHours: text("opening_hours").notNull().default(""),
  returnPolicy: text("return_policy").notNull().default(""),
  shippingPolicy: text("shipping_policy").notNull().default(""),
  currentCashBalanceCents: integer("current_cash_balance_cents").notNull().default(0),
  autonomyPolicy: jsonb("autonomy_policy").$type<AutonomyPolicy>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 2. Proveedores (Dolibarr / ERPNext)
export const suppliers = pgTable("suppliers", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  contactName: text("contact_name").notNull(),
  whatsapp: text("whatsapp").notNull().default(""),
  email: text("email").notNull().default(""),
  leadTimeDays: integer("lead_time_days").notNull().default(3),
  paymentTerms: text("payment_terms").notNull().default("Contado"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 3. Catálogo & Variantes de Stock (Medusa + UCP + pgvector embeddings)
export const productVariants = pgTable(
  "product_variants",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    supplierId: text("supplier_id").references(() => suppliers.id, { onDelete: "set null" }),
    sku: text("sku").notNull(),
    barcode: text("barcode"),
    name: text("name").notNull(),
    category: text("category").notNull(),
    description: text("description").notNull().default(""),
    imageUrl: text("image_url"),
    costCents: integer("cost_cents").notNull(),
    priceCents: integer("price_cents").notNull(),
    stockQty: integer("stock_qty").notNull().default(0),
    reorderPoint: integer("reorder_point").notNull().default(5),
    targetCoverageDays: integer("target_coverage_days").notNull().default(14),
    minOrderQty: integer("min_order_qty").notNull().default(5),
    avgDailySales: doublePrecision("avg_daily_sales").notNull().default(0.5),
    lastSoldAt: timestamp("last_sold_at", { withTimezone: true }).defaultNow().notNull(),
    ucpAttributes: jsonb("ucp_attributes")
      .$type<Record<string, string | number | boolean>>()
      .notNull()
      .default({}),
    agentReadyScore: integer("agent_ready_score").notNull().default(80),
    embedding: vector("embedding", { dimensions: 768 }),
    active: boolean("active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("product_variants_store_sku_idx").on(table.storeId, table.sku),
    index("product_variants_embedding_idx").using("hnsw", table.embedding.op("vector_cosine_ops")),
  ]
);

// 4. CRM de Contactos (Twenty CRM)
export const contacts = pgTable(
  "contacts",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    pipelineStage: text("pipeline_stage").notNull().default("lead"),
    lifetimeValueCents: integer("lifetime_value_cents").notNull().default(0),
    ordersCount: integer("orders_count").notNull().default(0),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    notes: text("notes").notNull().default(""),
    lastInteractionAt: timestamp("last_interaction_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("contacts_store_phone_idx").on(table.storeId, table.phone)]
);

// 5. Pedidos & Ventas POS Offline-First (Medusa + Idempotency Key)
export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    orderNumber: text("order_number").notNull(),
    channel: text("channel").notNull(),
    contactId: text("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    customerName: text("customer_name"),
    paymentMethod: text("payment_method").notNull(),
    status: text("status").notNull().default("paid"),
    subtotalCents: integer("subtotal_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    taxCents: integer("tax_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    grossMarginCents: integer("gross_margin_cents").notNull().default(0),
    offlineCreated: boolean("offline_created").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("orders_store_idempotency_idx").on(table.storeId, table.idempotencyKey)]
);

export const orderItems = pgTable("order_items", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  variantId: text("variant_id")
    .notNull()
    .references(() => productVariants.id, { onDelete: "restrict" }),
  sku: text("sku").notNull(),
  name: text("name").notNull(),
  qty: integer("qty").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
  unitCostCents: integer("unit_cost_cents").notNull(),
  lineTotalCents: integer("line_total_cents").notNull(),
});

// 6. Bandeja Omnicanal & Handoff IA <-> Humano (Chatwoot)
export const conversations = pgTable("conversations", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  contactId: text("contact_id")
    .notNull()
    .references(() => contacts.id, { onDelete: "cascade" }),
  channel: text("channel").notNull().default("whatsapp"),
  assigneeMode: text("assignee_mode").notNull().default("ai"),
  status: text("status").notNull().default("open"),
  handoffReason: text("handoff_reason"),
  sentiment: text("sentiment").notNull().default("neutral"),
  unreadCount: integer("unread_count").notNull().default(0),
  lastMessagePreview: text("last_message_preview").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  sender: text("sender").notNull(), // customer | ai | human
  content: text("content").notNull(),
  mediaType: text("media_type").notNull().default("text"),
  transcript: text("transcript"),
  provider: text("provider"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 7. Flujo de Caja & Órdenes de Compra (Dolibarr / ERPNext)
export const cashflowMovements = pgTable("cashflow_movements", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // inflow | outflow
  status: text("status").notNull().default("posted"), // posted | scheduled
  category: text("category").notNull(),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  dueDate: text("due_date").notNull(), // YYYY-MM-DD
  occurredAt: timestamp("occurred_at", { withTimezone: true }),
  referenceType: text("reference_type"),
  referenceId: text("reference_id"),
  invoiceMetadata: jsonb("invoice_metadata").$type<{
    vendor?: string;
    invoiceNumber?: string;
    confidence?: number;
    extractedBy?: "gemini" | "mock";
  }>(),
});

export const purchaseOrders = pgTable("purchase_orders", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  supplierId: text("supplier_id")
    .notNull()
    .references(() => suppliers.id, { onDelete: "restrict" }),
  supplierName: text("supplier_name").notNull(),
  status: text("status").notNull().default("draft"),
  totalCostCents: integer("total_cost_cents").notNull(),
  expectedAt: text("expected_at").notNull(),
  generatedByAgent: boolean("generated_by_agent").notNull().default(true),
  items: jsonb("items")
    .$type<
      Array<{
        variantId: string;
        sku: string;
        name: string;
        qty: number;
        unitCostCents: number;
        lineCostCents: number;
      }>
    >()
    .notNull()
    .default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// 8. Centro de Aprobaciones & Auditoría Agéntica
export const agentProposals = pgTable("agent_proposals", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  agentName: text("agent_name").notNull(),
  actionType: text("action_type").notNull(),
  riskLevel: text("risk_level").notNull(),
  autonomyLevel: text("autonomy_level").notNull(),
  status: text("status").notNull().default("pending"),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  rationale: text("rationale").notNull(),
  estimatedImpactCents: integer("estimated_impact_cents").notNull().default(0),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  approvedBy: text("approved_by"),
  executedAt: timestamp("executed_at", { withTimezone: true }),
  executionResult: text("execution_result"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const agentAuditLogs = pgTable("agent_audit_logs", {
  id: text("id").primaryKey(),
  storeId: text("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  agentName: text("agent_name").notNull(),
  action: text("action").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  latencyMs: integer("latency_ms").notNull().default(0),
  autonomyDecision: text("autonomy_decision").notNull(),
  summary: text("summary").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
