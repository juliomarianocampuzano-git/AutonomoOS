import {
  buildReorderRecommendations,
  calculateMarginPercent,
  classifyInventoryHealth,
  detectDeadStockBundles,
  evaluateAutonomyDecision,
  formatCurrencyCents,
  projectCashflow30Days,
  type AgentProposal,
  type ProductVariant,
} from "@autonomo/commerce-core";
import type { CommerceRepository } from "@autonomo/db";
import { HybridLlmRouter, type RouterConfig } from "./router.js";

const ESCALATION_PATTERNS = [
  /reclamo/i,
  /reembols/i,
  /devoluci[oó]n/i,
  /roto|abiert[ao]|dañad[ao]|vencid[ao]|mal estado/i,
  /hablar con (un )?(humano|encargado|persona|dueño)/i,
  /estafa|horrible|p[eé]simo|queja/i,
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function rankMatchingVariants(query: string, variants: ProductVariant[]): ProductVariant[] {
  const normQuery = normalizeText(query);
  const stopWords = new Set(["para", "tienen", "stock", "precio", "cuanto", "sale", "hola", "bolsa", "bolsas", "quiero"]);
  const queryTokens = normQuery
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));

  return variants
    .map((v) => {
      const normName = normalizeText(v.name);
      const normSku = normalizeText(v.sku);
      const normCat = normalizeText(v.category);
      const nameTokens = normName.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);

      let score = 0;
      if (normQuery.includes(normSku)) score += 100;
      if (normQuery.includes(normName)) score += 80;
      for (const qt of queryTokens) {
        if (nameTokens.includes(qt)) {
          // Give extra weight to distinctive words vs generic weights like 250g/cafe
          score += /^(cafe|250g|500g|1l)$/.test(qt) ? 4 : 15;
        } else if (normName.includes(qt)) {
          score += 8;
        } else if (normCat.includes(qt)) {
          score += 3;
        }
      }
      return { variant: v, score };
    })
    .filter((entry) => entry.score >= 10)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.variant);
}

function stripCodeFences(raw: string): string {
  return raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    return JSON.parse(stripCodeFences(raw)) as T;
  } catch {
    return null;
  }
}

function inferCatalogFallback(rawInput: string, imageDescription?: string) {
  const combined = `${rawInput} ${imageDescription ?? ""}`.trim();
  const priceMatch = combined.match(/(?:venta|precio|pvp|sale|usd|\$)\s*[:=]?\s*\$?\s*(\d+(?:[.,]\d{1,2})?)/i);
  const costMatch = combined.match(/(?:costo|coste|compra)\s*[:=]?\s*\$?\s*(\d+(?:[.,]\d{1,2})?)/i);
  const stockMatch = combined.match(/(?:stock|cant(?:idad)?|unidades|u\.)\s*[:=]?\s*(\d+)/i);
  const weightMatch = combined.match(/(\d+)\s*(g|gr|ml|l|kg)\b/i);

  const parsedPrice = priceMatch ? Number(priceMatch[1]!.replace(",", ".")) : 14.9;
  const parsedCost = costMatch ? Number(costMatch[1]!.replace(",", ".")) : Number((parsedPrice * 0.45).toFixed(2));
  const stockQty = stockMatch ? Number(stockMatch[1]!) : 12;

  // Clean product name from leading text before metadata tokens
  const cleanTitle = rawInput
    .replace(/(?:costo|coste|venta|precio|pvp|stock|cantidad|unidades)\s*[:=]?\s*\$?\s*\d+(?:[.,]\d{1,2})?/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[-,.\s]+|[-,.\s]+$/g, "")
    .trim();

  const name =
    cleanTitle.length >= 4
      ? cleanTitle.charAt(0).toUpperCase() + cleanTitle.slice(1, 68)
      : "Producto Artesanal Casa Brava";

  let category = "Almacén";
  if (/caf[eé]|espresso|grano|tueste|etiop|colombia|brasil/i.test(combined)) category = "Café en grano";
  else if (/t[eé]|matcha|infusi[oó]n|chai/i.test(combined)) category = "Té & Infusiones";
  else if (/avena|leche|almendra|bebida/i.test(combined)) category = "Lácteos & Vegetales";
  else if (/prensa|taza|vaso|filtro|molinillo|v60/i.test(combined)) category = "Accesorios";
  else if (/croissant|medialuna|pan|bud[ií]n|cookie|torta/i.test(combined)) category = "Panadería";

  const skuPrefix = category.slice(0, 3).toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const wordToken =
    name
      .split(/\s+/)
      .map((w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))
      .find((w) => {
        const up = w.toUpperCase();
        return (
          w.length >= 3 &&
          !/^(DE|LA|EL|LOS|LAS|CON|SIN|BOLSA|POR|PARA)$/i.test(w) &&
          !up.startsWith(skuPrefix)
        );
      })
      ?.slice(0, 3)
      .toUpperCase() ?? "SKU";
  const weightSuffix = weightMatch ? weightMatch[1]! : String(Math.floor(100 + Math.random() * 899));
  const sku = `${skuPrefix}-${wordToken}-${weightSuffix}`;

  const ucpAttributes: Record<string, string | number | boolean> = {
    catalogSource: "catalog-agent",
    agentVerified: true,
  };
  if (weightMatch) {
    ucpAttributes.netMeasure = `${weightMatch[1]}${weightMatch[2]!.toLowerCase()}`;
  }
  if (/vegan|vegetal|avena/i.test(combined)) ucpAttributes.vegan = true;
  if (/org[aá]nic|artesanal/i.test(combined)) ucpAttributes.artisanal = true;

  return {
    sku,
    name,
    category,
    description: `${name}. Ficha enriquecida automáticamente por Catalog-Agent para búsqueda humana y agentes de compra MCP/UCP.`,
    costCents: Math.max(50, Math.round(parsedCost * 100)),
    priceCents: Math.max(100, Math.round(parsedPrice * 100)),
    stockQty: Math.max(0, Math.floor(stockQty)),
    ucpAttributes,
  };
}

function parseInvoiceFallback(rawText: string) {
  const amountMatch =
    rawText.match(/(?:total|importe|monto|pagar)\s*[:=]?\s*(?:usd|ars|\$)?\s*(\d+(?:[.,]\d{1,2})?)/i) ??
    rawText.match(/\$\s*(\d+(?:[.,]\d{1,2})?)/);
  const invoiceNumMatch = rawText.match(/(?:factura|fc|nro|n°|#)\s*[:.]?\s*([A-Z0-9-]{3,16})/i);
  const dateMatch = rawText.match(/(\d{4}-\d{2}-\d{2})/);
  const vendorMatch = rawText.match(
    /(?:proveedor|emisor)\s*[:=]?\s*([A-Za-zÁÉÍÓÚÑáéíóúñ0-9 .&'-]{3,50}?)(?=\s+(?:total|importe|monto|vencimiento|factura|fecha)\b|[.,;\n]|$)/i
  );

  const amount = amountMatch ? Number(amountMatch[1]!.replace(",", ".")) : 0;
  const hasExplicitAmount = Boolean(amountMatch && amount > 0);
  const vendor = vendorMatch
    ? vendorMatch[1]!.trim().replace(/[.,;]+$/, "")
    : /tostadores/i.test(rawText)
      ? "Tostadores Andinos S.A."
      : /alquiler|inmobiliaria/i.test(rawText)
        ? "Inmobiliaria Palermo"
        : /edenor|luz|internet|fibra/i.test(rawText)
          ? "Servicios Públicos"
          : "Proveedor General";

  const category = /alquiler/i.test(rawText)
    ? "Alquiler"
    : /sueldo|n[oó]mina|salario/i.test(rawText)
      ? "Nómina"
      : /luz|agua|gas|internet|fibra/i.test(rawText)
        ? "Servicios"
        : "Proveedores";

  const defaultDue = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  return {
    vendor,
    invoiceNumber: invoiceNumMatch ? invoiceNumMatch[1]!.toUpperCase() : `FC-${Date.now().toString().slice(-5)}`,
    amountCents: hasExplicitAmount ? Math.round(amount * 100) : 45_000,
    dueDate: dateMatch ? dateMatch[1]! : defaultDue,
    category,
    confidence: hasExplicitAmount ? 0.92 : 0.68,
  };
}

export class AutonomoAgentOrchestrator {
  private readonly repo: CommerceRepository;
  private readonly router: HybridLlmRouter;

  constructor(repo: CommerceRepository, routerConfig?: RouterConfig) {
    this.repo = repo;
    this.router = new HybridLlmRouter(routerConfig);
  }

  /**
   * 1) Catalog-Agent: convierte texto desordenado o foto en SKU estructurado UCP/MCP (auto_executed)
   */
  async enrichCatalogItem(params: { rawInput: string; imageDescription?: string }) {
    const fallbackObj = inferCatalogFallback(params.rawInput, params.imageDescription);
    const llm = await this.router.complete({
      taskType: "multimodal_vision",
      jsonMode: true,
      systemPrompt:
        "Eres Catalog-Agent de AutonomoOS. Convierte una nota informal de producto en JSON estricto con campos: sku, name, category, description (mínimo 45 caracteres), costCents (entero), priceCents (entero), stockQty (entero), ucpAttributes (objeto clave-valor).",
      userPrompt: `Entrada del comerciante: ${params.rawInput}\nDescripción visual opcional: ${params.imageDescription ?? "ninguna"}`,
      fallback: () => JSON.stringify(fallbackObj),
    });

    const parsed = parseJsonSafe<typeof fallbackObj>(llm.text) ?? fallbackObj;
    const costCents = Math.max(10, Math.round(Number(parsed.costCents) || fallbackObj.costCents));
    const priceCents = Math.max(costCents + 50, Math.round(Number(parsed.priceCents) || fallbackObj.priceCents));

    const variant: ProductVariant = await this.repo.upsertVariant({
      sku: String(parsed.sku || fallbackObj.sku),
      name: String(parsed.name || fallbackObj.name),
      category: String(parsed.category || fallbackObj.category),
      description: String(parsed.description || fallbackObj.description),
      costCents,
      priceCents,
      stockQty: Math.max(0, Math.floor(Number(parsed.stockQty) || fallbackObj.stockQty)),
      ucpAttributes: parsed.ucpAttributes ?? fallbackObj.ucpAttributes,
    });

    const margin = calculateMarginPercent(variant.priceCents, variant.costCents);
    const notes = `SKU ${variant.sku} creado con Agent-Readiness ${variant.agentReadyScore}/100 y margen bruto del ${margin}%.`;

    await this.repo.addAuditLog({
      agentName: "catalog-agent",
      action: "catalog_enrichment",
      provider: llm.provider,
      model: llm.model,
      latencyMs: llm.latencyMs,
      autonomyDecision: "auto_executed",
      summary: notes,
    });

    return { variant, provider: llm.provider, notes };
  }

  /**
   * 2) Sales-Agent: atención omnicanal (WhatsApp/IG) con stock real y handoff automático a humano
   */
  async replyToConversation(params: {
    conversationId: string;
    inboundText: string;
    mediaType?: "text" | "audio" | "image";
  }) {
    const conv = await this.repo.getConversation(params.conversationId);
    if (!conv) {
      throw new Error(`Conversación no encontrada: ${params.conversationId}`);
    }

    // Guardrail crítico: si un humano tomó la conversación, la IA NO interrumpe
    if (conv.assigneeMode === "human") {
      return {
        replied: false,
        escalatedToHuman: true,
        handoffReason: conv.handoffReason ?? "Atendido manualmente por humano",
        provider: "mock" as const,
      };
    }

    const needsEscalation = ESCALATION_PATTERNS.some((rx) => rx.test(params.inboundText));
    if (needsEscalation) {
      const reason = "Detectado reclamo, solicitud de reembolso o pedido explícito de atención humana.";
      await this.repo.setConversationHandoff(conv.id, "human", reason);
      const handoffReply = `Gracias por avisarnos, ${conv.customerName.split(" ")[0]}. Ya marqué tu caso como prioridad y te paso directamente con el encargado de Casa Brava para resolverlo enseguida.`;
      await this.repo.appendMessage(conv.id, {
        sender: "ai",
        content: handoffReply,
        mediaType: "text",
        provider: "mock",
      });
      await this.repo.addAuditLog({
        agentName: "sales-agent",
        action: "human_handoff_escalation",
        provider: "mock",
        model: "guardrail-escalation",
        latencyMs: 6,
        autonomyDecision: "auto_executed",
        summary: `Escaló chat de ${conv.customerName} a humano (${reason})`,
      });
      return {
        replied: true,
        replyText: handoffReply,
        escalatedToHuman: true,
        handoffReason: reason,
        provider: "mock" as const,
      };
    }

    const [store, variants] = await Promise.all([this.repo.getStore(), this.repo.listVariants()]);
    const normalized = normalizeText(params.inboundText);
    const matched = rankMatchingVariants(params.inboundText, variants);

    const catalogContext = (matched.length > 0 ? matched : variants.slice(0, 6))
      .map(
        (v) =>
          `- ${v.name} (SKU ${v.sku}): $${(v.priceCents / 100).toFixed(2)}, stock actual: ${v.stockQty} u.`
      )
      .join("\n");

    const buildFallbackReply = () => {
      if (matched.length > 0) {
        const primary = matched[0]!;
        if (primary.stockQty <= 0) {
          const alt = variants.find((v) => v.category === primary.category && v.stockQty > 0) ?? variants[0]!;
          return `¡Hola ${conv.customerName.split(" ")[0]}! En este momento ${primary.name} está temporalmente agotado (llega reposición en 48h). Si querés te anoto para avisarte primero, o te puedo ofrecer ${alt.name} ($${(alt.priceCents / 100).toFixed(2)}, ${alt.stockQty} u. disponibles hoy).`;
        }
        return `¡Hola ${conv.customerName.split(" ")[0]}! Sí, tenemos ${primary.name} en stock (${primary.stockQty} u. disponibles) a $${(primary.priceCents / 100).toFixed(2)}. ${store.shippingPolicy} ¿Querés que te separe unidades para retirar o enviar hoy?`;
      }
      if (/horario|abiert|direcci[oó]n|donde|ubicaci[oó]n/i.test(normalized)) {
        return `¡Hola! Estamos en ${store.address}. Nuestro horario es ${store.openingHours}. ${store.shippingPolicy}`;
      }
      return `¡Hola ${conv.customerName.split(" ")[0]}! Soy el asistente de ${store.name}. Hoy tenemos stock fresco de Café Brasil Santos ($12.90), Café Colombia Huila ($15.90, últimas unidades), Matcha Ceremonial ($23.50) y Granola Artesanal ($8.90). ¿Qué producto estás buscando?`;
    };

    const llm = await this.router.complete({
      taskType: params.mediaType === "audio" ? "multimodal_vision" : "fast_chat",
      systemPrompt: `Eres Sales-Agent de ${store.name}. Responde en español rioplatense cordial y conciso (máximo 3 frases). Usa SOLO los datos reales del inventario y políticas provistos; jamás inventes stock ni precios. Si un producto tiene stock 0, ofrece aviso de reposición o alternativa.`,
      userPrompt: `Cliente: ${conv.customerName}\nMensaje (${params.mediaType ?? "text"}): ${params.inboundText}\n\nPolíticas: ${store.openingHours} | ${store.shippingPolicy}\nCatálogo relevante:\n${catalogContext}`,
      fallback: buildFallbackReply,
    });

    await this.repo.appendMessage(conv.id, {
      sender: "ai",
      content: llm.text,
      mediaType: "text",
      provider: llm.provider,
    });

    await this.repo.addAuditLog({
      agentName: "sales-agent",
      action: "whatsapp_reply_stock_check",
      provider: llm.provider,
      model: llm.model,
      latencyMs: llm.latencyMs,
      autonomyDecision: "auto_executed",
      summary: `Respondió a ${conv.customerName} consultando stock real (${matched.length} coincidencias).`,
    });

    return {
      replied: true,
      replyText: llm.text,
      escalatedToHuman: false,
      provider: llm.provider,
    };
  }

  /**
   * 3) Inventory-Agent: audita quiebres y stock muerto, aplicando guardrails para crear propuestas sin duplicar
   */
  async runInventoryAudit() {
    const [store, variants, suppliers, existingProposals] = await Promise.all([
      this.repo.getStore(),
      this.repo.listVariants(),
      this.repo.listSuppliers(),
      this.repo.listProposals("pending"),
    ]);

    const now = new Date();
    const reorders = buildReorderRecommendations(variants, suppliers, now);
    const deadBundles = detectDeadStockBundles(variants, store.autonomyPolicy.minMarginPercent, now);

    const newProposals: AgentProposal[] = [];

    const hasPendingReorder = existingProposals.some((p) => p.actionType === "purchase_order");
    if (reorders.length > 0 && !hasPendingReorder) {
      const totalCostCents = reorders.reduce((s, r) => s + r.totalCostCents, 0);
      const decision = evaluateAutonomyDecision({
        actionType: "purchase_order",
        purchaseCostCents: totalCostCents,
        policy: store.autonomyPolicy,
      });

      const created = await this.repo.createProposal({
        agentName: "inventory-agent",
        actionType: "purchase_order",
        riskLevel: decision.riskLevel,
        autonomyLevel: decision.autonomyLevel,
        status: "pending",
        title: `Reponer ${reorders.reduce((s, r) => s + r.items.length, 0)} SKUs críticos en ${reorders.length} proveedor(es)`,
        summary: `Borradores de OC por ${formatCurrencyCents(totalCostCents, store.currency, store.locale)} listos para aprobar en 1 clic.`,
        rationale: decision.reason,
        estimatedImpactCents: Math.round(totalCostCents * 2.2),
        payload: {
          purchaseOrders: reorders.map((r) => ({
            supplierId: r.supplierId,
            supplierName: r.supplierName,
            leadTimeDays: r.leadTimeDays,
            totalCostCents: r.totalCostCents,
            items: r.items.map((i) => ({
              variantId: i.variantId,
              sku: i.sku,
              name: i.name,
              qty: i.recommendedQty,
              unitCostCents: i.unitCostCents,
              lineCostCents: i.lineCostCents,
            })),
          })),
        },
      });
      newProposals.push(created);
    }

    const hasPendingBundle = existingProposals.some((p) => p.actionType === "bundle_discount");
    if (deadBundles.length > 0 && !hasPendingBundle) {
      const topBundle = deadBundles[0]!;
      const decision = evaluateAutonomyDecision({
        actionType: "bundle_discount",
        discountPercent: topBundle.discountPercent,
        resultingMarginPercent: topBundle.bundleMarginPercent,
        policy: store.autonomyPolicy,
      });

      const created = await this.repo.createProposal({
        agentName: "inventory-agent",
        actionType: "bundle_discount",
        riskLevel: decision.riskLevel,
        autonomyLevel: decision.autonomyLevel,
        status: "pending",
        title: `Liquidar ${topBundle.deadName} en combo (-${topBundle.discountPercent}%)`,
        summary: `Combo con ${topBundle.anchorName} a ${formatCurrencyCents(topBundle.promoBundlePriceCents, store.currency, store.locale)} (margen ${topBundle.bundleMarginPercent}%).`,
        rationale: topBundle.rationale,
        estimatedImpactCents: topBundle.tiedCapitalCents,
        payload: {
          deadVariantId: topBundle.deadVariantId,
          anchorVariantId: topBundle.anchorVariantId,
          discountPercent: topBundle.discountPercent,
          newPromoPriceCents: Math.round(
            (variants.find((v) => v.id === topBundle.deadVariantId)?.priceCents ?? 2000) *
              (1 - topBundle.discountPercent / 100)
          ),
          bundlePriceCents: topBundle.promoBundlePriceCents,
        },
      });
      newProposals.push(created);
    }

    const summary = `Auditoría completada: ${reorders.length} proveedores con reposición sugerida, ${deadBundles.length} oportunidades de liquidación dead-stock, ${newProposals.length} nuevas propuestas creadas.`;

    await this.repo.addAuditLog({
      agentName: "inventory-agent",
      action: "daily_stock_audit",
      provider: "mock",
      model: "commerce-core-inventory",
      latencyMs: 14,
      autonomyDecision: newProposals.length > 0 ? "pending_approval" : "auto_executed",
      summary,
    });

    return { newProposals, summary, provider: "mock" as const };
  }

  /**
   * 4) Cashflow-Agent: lee texto o foto de factura de proveedor (Gemini Vision), aplica guardrail de confianza y agenda flujo de caja
   */
  async scanSupplierInvoice(params: { rawText: string; imageBase64?: string; mimeType?: string }) {
    const store = await this.repo.getStore();
    const fallback = parseInvoiceFallback(params.rawText);

    const llm = await this.router.complete({
      taskType: "multimodal_vision",
      jsonMode: true,
      imageBase64: params.imageBase64,
      mimeType: params.mimeType,
      systemPrompt:
        "Eres Cashflow-Agent de AutonomoOS. Extrae datos de una factura o comprobante de gasto en JSON estricto: vendor, invoiceNumber, amountCents (entero en centavos), dueDate (YYYY-MM-DD), category (Proveedores|Alquiler|Servicios|Nómina), confidence (0 a 1).",
      userPrompt: params.rawText || "Analiza la factura adjunta en imagen.",
      fallback: () => JSON.stringify(fallback),
    });

    const extracted = parseJsonSafe<typeof fallback>(llm.text) ?? fallback;
    const confidence = Math.max(0, Math.min(1, Number(extracted.confidence) || fallback.confidence));
    const amountCents = Math.max(100, Math.round(Number(extracted.amountCents) || fallback.amountCents));
    const normalized = {
      vendor: String(extracted.vendor || fallback.vendor),
      invoiceNumber: String(extracted.invoiceNumber || fallback.invoiceNumber),
      amountCents,
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(extracted.dueDate))
        ? String(extracted.dueDate)
        : fallback.dueDate,
      category: String(extracted.category || fallback.category),
      confidence,
    };

    const decision = evaluateAutonomyDecision({
      actionType: "cashflow_alert",
      confidence: normalized.confidence,
      policy: store.autonomyPolicy,
    });

    let movementId: string | undefined;
    let proposalId: string | undefined;

    if (decision.autonomyLevel === "auto_executed") {
      const mv = await this.repo.addCashflowMovement({
        type: "outflow",
        status: "scheduled",
        category: normalized.category,
        description: `Factura #${normalized.invoiceNumber} — ${normalized.vendor}`,
        amountCents: normalized.amountCents,
        dueDate: normalized.dueDate,
        referenceType: "supplier_invoice",
        invoiceMetadata: {
          vendor: normalized.vendor,
          invoiceNumber: normalized.invoiceNumber,
          confidence: normalized.confidence,
          extractedBy: llm.provider === "gemini" ? "gemini" : "mock",
        },
      });
      movementId = mv.id;
    } else {
      const prop = await this.repo.createProposal({
        agentName: "cashflow-agent",
        actionType: "cashflow_alert",
        riskLevel: "medium",
        autonomyLevel: "pending_approval",
        status: "pending",
        title: `Confirmar gasto detectado: ${normalized.vendor} ($${(normalized.amountCents / 100).toFixed(2)})`,
        summary: `Confianza OCR ${Math.round(normalized.confidence * 100)}% (<85%). Verifica monto y vencimiento ${normalized.dueDate}.`,
        rationale: decision.reason,
        estimatedImpactCents: -normalized.amountCents,
        payload: normalized,
      });
      proposalId = prop.id;
    }

    await this.repo.addAuditLog({
      agentName: "cashflow-agent",
      action: "invoice_ocr_extract",
      provider: llm.provider,
      model: llm.model,
      latencyMs: llm.latencyMs,
      autonomyDecision: decision.autonomyLevel,
      summary: `Factura ${normalized.invoiceNumber} (${normalized.vendor}, $${(normalized.amountCents / 100).toFixed(2)}) → ${decision.autonomyLevel}.`,
    });

    return {
      extracted: normalized,
      autonomyLevel: decision.autonomyLevel,
      movementId,
      proposalId,
      provider: llm.provider,
    };
  }

  /**
   * 5) Boss-Brief-Agent: Resumen ejecutivo diario de 3 tarjetas
   */
  async generateBossBrief() {
    const [store, variants, orders, proposals, conversations, movements] = await Promise.all([
      this.repo.getStore(),
      this.repo.listVariants(),
      this.repo.listOrders(),
      this.repo.listProposals("pending"),
      this.repo.listConversations(),
      this.repo.listCashflowMovements(),
    ]);

    const recentRevenueCents = orders.reduce((s, o) => s + o.totalCents, 0);
    const recentMarginCents = orders.reduce((s, o) => s + o.grossMarginCents, 0);
    const grossMarginPercent =
      recentRevenueCents > 0 ? Math.round((recentMarginCents / recentRevenueCents) * 100) : 54;

    const health = variants.map((v) => classifyInventoryHealth(v));
    const urgentSkus = health.filter((h) => h.status === "stockout" || h.status === "critical");
    const deadStockCents = health
      .filter((h) => h.status === "dead_stock")
      .reduce((s, h) => s + h.tiedCapitalCents, 0);
    const waitingHuman = conversations.filter((c) => c.assigneeMode === "human" && c.status !== "resolved");

    const dailyGrossMargin = variants.reduce(
      (sum, v) => sum + Math.round(v.avgDailySales * Math.max(0, v.priceCents - v.costCents)),
      0
    );
    const forecast = projectCashflow30Days({
      startingBalanceCents: store.currentCashBalanceCents,
      movements,
      avgDailySalesCents: Math.max(10_000, Math.round(dailyGrossMargin * 0.7)),
      safetyBufferCents: store.autonomyPolicy.cashSafetyBufferCents,
    });

    const proposalsImpact = proposals.reduce((s, p) => s + Math.max(0, p.estimatedImpactCents), 0);

    const headlineFallback = forecast.crunchDetected
      ? `Prioridad de hoy: liberar caja antes del ${forecast.crunchDate} y reponer ${urgentSkus.length} SKUs críticos.`
      : `Operación estable con ${proposals.length} acciones autónomas listas para aprobar en 1 clic.`;

    const llm = await this.router.complete({
      taskType: "deep_reasoning",
      systemPrompt:
        "Eres Boss-Brief-Agent. Redacta en UNA sola oración ejecutiva en español el foco estratégico del día para el dueño del comercio.",
      userPrompt: `Ventas recientes: $${(recentRevenueCents / 100).toFixed(2)}, margen ${grossMarginPercent}%, propuestas pendientes: ${proposals.length} (+$${(proposalsImpact / 100).toFixed(2)}), SKUs urgentes: ${urgentSkus.length}, chats esperando humano: ${waitingHuman.length}, alerta caja: ${forecast.crunchDate ?? "ninguna"}.`,
      fallback: () => headlineFallback,
    });

    return {
      headline: llm.text,
      yesterdayRevenueCents: recentRevenueCents,
      grossMarginPercent,
      pendingApprovalsCount: proposals.length,
      cards: [
        {
          id: "card_revenue",
          kind: "revenue" as const,
          title: "Qué generó dinero",
          metric: formatCurrencyCents(recentRevenueCents, store.currency, store.locale),
          detail: `${orders.length} pedidos multicanal (POS + WhatsApp + MCP) con ${grossMarginPercent}% de margen bruto promedio.`,
        },
        {
          id: "card_approvals",
          kind: "approvals" as const,
          title: "Listas para aprobar en 1 clic",
          metric: `${proposals.length} acciones`,
          detail:
            proposals.length > 0
              ? `Impacto estimado de +${formatCurrencyCents(proposalsImpact, store.currency, store.locale)} en ventas protegidas y liquidez.`
              : "Bandeja de aprobaciones al día. Tus agentes siguen monitoreando 24/7.",
        },
        {
          id: "card_risk",
          kind: "risk" as const,
          title: "Riesgos de stock, caja y chat",
          metric: `${urgentSkus.length} SKUs · ${waitingHuman.length} chat`,
          detail: forecast.crunchDetected
            ? `Caja debajo del colchón el ${forecast.crunchDate}. Capital parado: ${formatCurrencyCents(deadStockCents, store.currency, store.locale)}.`
            : `Sin tensión de caja a 30 días. Capital inmovilizado: ${formatCurrencyCents(deadStockCents, store.currency, store.locale)}.`,
        },
      ],
      provider: llm.provider,
    };
  }
}
