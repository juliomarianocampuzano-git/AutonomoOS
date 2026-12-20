import { z } from "zod";

export const StoreChannelSchema = z.enum(["pos", "whatsapp", "instagram", "web", "mcp_agent"]);
export type StoreChannel = z.infer<typeof StoreChannelSchema>;

export const PaymentMethodSchema = z.enum(["cash", "card", "transfer", "qr", "ap2_mandate"]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const OrderStatusSchema = z.enum(["pending", "paid", "fulfilled", "cancelled", "refunded"]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const PipelineStageSchema = z.enum(["lead", "customer", "vip", "at_risk"]);
export type PipelineStage = z.infer<typeof PipelineStageSchema>;

export const ConversationAssigneeSchema = z.enum(["ai", "human"]);
export type ConversationAssignee = z.infer<typeof ConversationAssigneeSchema>;

export const ConversationStatusSchema = z.enum(["open", "pending_human", "resolved"]);
export type ConversationStatus = z.infer<typeof ConversationStatusSchema>;

export const CashflowTypeSchema = z.enum(["inflow", "outflow"]);
export type CashflowType = z.infer<typeof CashflowTypeSchema>;

export const CashflowStatusSchema = z.enum(["posted", "scheduled"]);
export type CashflowStatus = z.infer<typeof CashflowStatusSchema>;

export const ProposalActionTypeSchema = z.enum([
  "purchase_order",
  "bundle_discount",
  "price_adjustment",
  "cashflow_alert",
  "whatsapp_campaign",
  "catalog_enrichment",
  "faq_reply",
  "stock_check",
  "abandoned_cart_reminder",
]);
export type ProposalActionType = z.infer<typeof ProposalActionTypeSchema>;

export const ProposalStatusSchema = z.enum(["pending", "approved", "rejected", "executed"]);
export type ProposalStatus = z.infer<typeof ProposalStatusSchema>;

export const RiskLevelSchema = z.enum(["low", "medium", "high"]);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const AutonomyLevelSchema = z.enum(["auto_executed", "pending_approval"]);
export type AutonomyLevel = z.infer<typeof AutonomyLevelSchema>;

export interface AutonomyPolicy {
  maxAutoDiscountPercent: number;
  minMarginPercent: number;
  maxAutoPurchaseCents: number;
  maxAutoPriceDeltaPercent: number;
  minInvoiceConfidence: number;
  cashSafetyBufferCents: number;
}

export const DEFAULT_AUTONOMY_POLICY: AutonomyPolicy = {
  maxAutoDiscountPercent: 10,
  minMarginPercent: 20,
  maxAutoPurchaseCents: 0, // Always require 1-click owner approval for supplier POs
  maxAutoPriceDeltaPercent: 5,
  minInvoiceConfidence: 0.85,
  cashSafetyBufferCents: 150_000, // $1,500.00 safety floor
};

export interface Store {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  currency: string;
  locale: string;
  timezone: string;
  taxRate: number;
  whatsappPhone: string;
  address: string;
  openingHours: string;
  returnPolicy: string;
  shippingPolicy: string;
  currentCashBalanceCents: number;
  autonomyPolicy: AutonomyPolicy;
}

export interface Supplier {
  id: string;
  storeId: string;
  name: string;
  contactName: string;
  whatsapp: string;
  email: string;
  leadTimeDays: number;
  paymentTerms: string;
}

export interface ProductVariant {
  id: string;
  storeId: string;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  description: string;
  imageUrl?: string;
  supplierId?: string;
  costCents: number;
  priceCents: number;
  stockQty: number;
  reorderPoint: number;
  targetCoverageDays: number;
  minOrderQty: number;
  avgDailySales: number;
  lastSoldAt: string;
  ucpAttributes: Record<string, string | number | boolean>;
  agentReadyScore: number; // 0..100
  active: boolean;
}

export interface Contact {
  id: string;
  storeId: string;
  name: string;
  phone: string;
  email?: string;
  pipelineStage: PipelineStage;
  lifetimeValueCents: number;
  ordersCount: number;
  tags: string[];
  notes: string;
  lastInteractionAt: string;
}

export interface OrderItem {
  variantId: string;
  sku: string;
  name: string;
  qty: number;
  unitPriceCents: number;
  unitCostCents: number;
  lineTotalCents: number;
}

export interface Order {
  id: string;
  storeId: string;
  idempotencyKey: string;
  orderNumber: string;
  channel: StoreChannel;
  contactId?: string;
  customerName?: string;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  grossMarginCents: number;
  items: OrderItem[];
  createdAt: string;
  syncedAt: string;
  offlineCreated?: boolean;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  sender: "customer" | "ai" | "human";
  content: string;
  mediaType: "text" | "audio" | "image";
  transcript?: string;
  provider?: "groq" | "gemini" | "mock";
  createdAt: string;
}

export interface Conversation {
  id: string;
  storeId: string;
  contactId: string;
  customerName: string;
  customerPhone: string;
  channel: "whatsapp" | "instagram" | "web";
  assigneeMode: ConversationAssignee;
  status: ConversationStatus;
  handoffReason?: string;
  sentiment: "positive" | "neutral" | "frustrated";
  unreadCount: number;
  lastMessagePreview: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface CashflowMovement {
  id: string;
  storeId: string;
  type: CashflowType;
  status: CashflowStatus;
  category: string;
  description: string;
  amountCents: number;
  dueDate: string; // YYYY-MM-DD
  occurredAt?: string;
  referenceType?: "order" | "purchase_order" | "rent" | "payroll" | "utility" | "supplier_invoice" | "manual";
  referenceId?: string;
  invoiceMetadata?: {
    vendor?: string;
    invoiceNumber?: string;
    confidence?: number;
    extractedBy?: "gemini" | "mock";
  };
}

export interface PurchaseOrderItem {
  variantId: string;
  sku: string;
  name: string;
  qty: number;
  unitCostCents: number;
  lineCostCents: number;
}

export interface PurchaseOrder {
  id: string;
  storeId: string;
  supplierId: string;
  supplierName: string;
  status: "draft" | "approved" | "sent" | "received";
  totalCostCents: number;
  expectedAt: string;
  generatedByAgent: boolean;
  items: PurchaseOrderItem[];
  createdAt: string;
}

export interface AgentProposal {
  id: string;
  storeId: string;
  agentName: "catalog-agent" | "sales-agent" | "inventory-agent" | "cashflow-agent" | "boss-brief-agent";
  actionType: ProposalActionType;
  riskLevel: RiskLevel;
  autonomyLevel: AutonomyLevel;
  status: ProposalStatus;
  title: string;
  summary: string;
  rationale: string;
  estimatedImpactCents: number;
  payload: Record<string, unknown>;
  createdAt: string;
  approvedBy?: string;
  executedAt?: string;
  executionResult?: string;
}

export interface AgentAuditLog {
  id: string;
  storeId: string;
  agentName: string;
  action: string;
  provider: "groq" | "gemini" | "mock";
  model: string;
  latencyMs: number;
  autonomyDecision: AutonomyLevel;
  summary: string;
  createdAt: string;
}

export interface CreateOrderInput {
  idempotencyKey: string;
  channel: StoreChannel;
  contactId?: string;
  customerName?: string;
  paymentMethod: PaymentMethod;
  discountPercent?: number;
  offlineCreated?: boolean;
  createdAt?: string;
  items: Array<{
    variantId: string;
    qty: number;
  }>;
}

export const CreateOrderInputSchema = z.object({
  idempotencyKey: z.string().min(4),
  channel: StoreChannelSchema,
  contactId: z.string().optional(),
  customerName: z.string().optional(),
  paymentMethod: PaymentMethodSchema,
  discountPercent: z.number().min(0).max(80).optional().default(0),
  offlineCreated: z.boolean().optional().default(false),
  createdAt: z.string().optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        qty: z.number().int().positive(),
      })
    )
    .min(1),
});
