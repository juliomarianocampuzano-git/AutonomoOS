import type {
  AgentAuditLog,
  AgentProposal,
  CashflowForecast,
  CashflowMovement,
  Contact,
  Conversation,
  CreateOrderInput,
  DeadStockBundleSuggestion,
  InventoryHealthItem,
  Order,
  ProductVariant,
  PurchaseOrder,
  ReorderRecommendation,
  Store,
  Supplier,
} from "@autonomo/commerce-core";

export interface BossBriefPayload {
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
}

export interface BootstrapPayload {
  mode: "mock" | "neon";
  store: Store;
  suppliers: Supplier[];
  variants: ProductVariant[];
  inventoryHealth: InventoryHealthItem[];
  reorderRecommendations: ReorderRecommendation[];
  deadStockBundles: DeadStockBundleSuggestion[];
  contacts: Contact[];
  orders: Order[];
  conversations: Conversation[];
  cashflowMovements: CashflowMovement[];
  cashflowForecast: CashflowForecast;
  purchaseOrders: PurchaseOrder[];
  proposals: AgentProposal[];
  auditLogs: AgentAuditLog[];
  bossBrief: BossBriefPayload | null;
}

export const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) || "http://localhost:8787";
export const MCP_BASE_URL = (import.meta.env.VITE_MCP_URL as string | undefined) || "http://localhost:8788";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data;
}

export const autonomoApi = {
  bootstrap: () => apiFetch<BootstrapPayload>("/api/bootstrap"),

  createOrder: (input: CreateOrderInput) =>
    apiFetch<{ order: Order; deduplicated: boolean }>("/api/orders", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  syncPosBatch: (orders: CreateOrderInput[]) =>
    apiFetch<{
      syncedCount: number;
      failedCount: number;
      results: Array<{
        idempotencyKey: string;
        ok: boolean;
        deduplicated?: boolean;
        orderNumber?: string;
        error?: string;
      }>;
    }>("/api/pos/sync", {
      method: "POST",
      body: JSON.stringify({ orders }),
    }),

  adjustStock: (variantId: string, deltaQty: number) =>
    apiFetch<{ item: ProductVariant }>(`/api/products/${encodeURIComponent(variantId)}/stock`, {
      method: "PATCH",
      body: JSON.stringify({ deltaQty }),
    }),

  enrichCatalog: (rawInput: string, imageDescription?: string) =>
    apiFetch<{ variant: ProductVariant; provider: string; notes: string }>(
      "/api/agents/catalog/enrich",
      {
        method: "POST",
        body: JSON.stringify({ rawInput, imageDescription }),
      }
    ),

  runInventoryAudit: () =>
    apiFetch<{ newProposals: AgentProposal[]; summary: string }>("/api/agents/inventory/audit", {
      method: "POST",
    }),

  runDailyCron: () =>
    apiFetch<{ executedAt: string; inventoryAudit: { summary: string }; bossBrief: BossBriefPayload }>(
      "/api/agents/cron/daily",
      { method: "POST" }
    ),

  decideProposal: (proposalId: string, decision: "approve" | "reject") =>
    apiFetch<{ proposal: AgentProposal }>(
      `/api/proposals/${encodeURIComponent(proposalId)}/decide`,
      {
        method: "POST",
        body: JSON.stringify({ decision, actor: "Dueño — Casa Brava" }),
      }
    ),

  scanInvoice: (params: { rawText: string; imageBase64?: string; mimeType?: string }) =>
    apiFetch<{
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
      provider: string;
    }>("/api/agents/cashflow/scan-invoice", {
      method: "POST",
      body: JSON.stringify(params),
    }),

  addCashflowMovement: (input: {
    type: "inflow" | "outflow";
    status: "posted" | "scheduled";
    category: string;
    description: string;
    amountCents: number;
    dueDate: string;
  }) =>
    apiFetch<{ movement: CashflowMovement }>("/api/cashflow", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  sendMessage: (
    conversationId: string,
    payload: { sender: "customer" | "human"; content: string; mediaType?: "text" | "audio" }
  ) =>
    apiFetch<{
      conversation: Conversation;
      aiResult: { replied: boolean; escalatedToHuman: boolean; provider: string } | null;
    }>(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  setHandoff: (conversationId: string, mode: "ai" | "human", reason?: string) =>
    apiFetch<{ conversation: Conversation }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/handoff`,
      {
        method: "POST",
        body: JSON.stringify({ mode, reason }),
      }
    ),

  resolveConversation: (conversationId: string) =>
    apiFetch<{ conversation: Conversation }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/resolve`,
      { method: "POST" }
    ),

  resetDemo: () => apiFetch<{ reset: boolean }>("/api/demo/reset", { method: "POST" }),

  // Direct MCP / UCP server calls
  fetchUcpManifest: async () => {
    const res = await fetch(`${MCP_BASE_URL}/.well-known/ucp`);
    if (!res.ok) throw new Error(`MCP HTTP ${res.status}`);
    return res.json() as Promise<Record<string, unknown>>;
  },

  callMcpRpc: async (method: string, params?: Record<string, unknown>) => {
    const res = await fetch(`${MCP_BASE_URL}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method,
        params,
      }),
    });
    return res.json() as Promise<Record<string, unknown>>;
  },
};
