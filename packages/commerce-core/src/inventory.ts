import type { ProductVariant, Supplier } from "./types.js";
import { calculateMarginPercent } from "./pricing.js";

export type InventoryHealthStatus = "stockout" | "critical" | "low" | "healthy" | "dead_stock";

export interface InventoryHealthItem {
  variantId: string;
  sku: string;
  name: string;
  category: string;
  stockQty: number;
  reorderPoint: number;
  avgDailySales: number;
  daysOfCoverage: number;
  daysSinceLastSale: number;
  tiedCapitalCents: number;
  marginPercent: number;
  status: InventoryHealthStatus;
}

export interface ReorderRecommendation {
  supplierId: string;
  supplierName: string;
  leadTimeDays: number;
  totalCostCents: number;
  urgency: "critical" | "high" | "normal";
  items: Array<{
    variantId: string;
    sku: string;
    name: string;
    currentStock: number;
    daysOfCoverage: number;
    recommendedQty: number;
    unitCostCents: number;
    lineCostCents: number;
  }>;
}

export interface DeadStockBundleSuggestion {
  deadVariantId: string;
  deadSku: string;
  deadName: string;
  anchorVariantId: string;
  anchorSku: string;
  anchorName: string;
  tiedCapitalCents: number;
  discountPercent: number;
  regularBundlePriceCents: number;
  promoBundlePriceCents: number;
  bundleMarginPercent: number;
  rationale: string;
}

export function calculateDaysOfCoverage(stockQty: number, avgDailySales: number): number {
  if (stockQty <= 0) return 0;
  if (avgDailySales <= 0) return 999;
  return Number((stockQty / avgDailySales).toFixed(1));
}

export function daysBetween(isoDate: string, now: Date): number {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 0;
  const diffMs = now.getTime() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function classifyInventoryHealth(
  variant: ProductVariant,
  now: Date = new Date()
): InventoryHealthItem {
  const daysOfCoverage = calculateDaysOfCoverage(variant.stockQty, variant.avgDailySales);
  const daysSinceLastSale = daysBetween(variant.lastSoldAt, now);
  const tiedCapitalCents = variant.stockQty * variant.costCents;
  const marginPercent = calculateMarginPercent(variant.priceCents, variant.costCents);

  let status: InventoryHealthStatus = "healthy";
  if (variant.stockQty <= 0) {
    status = "stockout";
  } else if (daysOfCoverage <= 3 || variant.stockQty <= Math.ceil(variant.reorderPoint * 0.5)) {
    status = "critical";
  } else if (variant.stockQty <= variant.reorderPoint || daysOfCoverage <= 7) {
    status = "low";
  } else if (daysSinceLastSale >= 45 || (daysOfCoverage >= 90 && variant.stockQty >= 10)) {
    status = "dead_stock";
  }

  return {
    variantId: variant.id,
    sku: variant.sku,
    name: variant.name,
    category: variant.category,
    stockQty: variant.stockQty,
    reorderPoint: variant.reorderPoint,
    avgDailySales: variant.avgDailySales,
    daysOfCoverage,
    daysSinceLastSale,
    tiedCapitalCents,
    marginPercent,
    status,
  };
}

export function buildReorderRecommendations(
  variants: ProductVariant[],
  suppliers: Supplier[],
  now: Date = new Date()
): ReorderRecommendation[] {
  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));
  const grouped = new Map<string, ReorderRecommendation>();

  for (const variant of variants) {
    if (!variant.active) continue;
    const health = classifyInventoryHealth(variant, now);
    if (health.status !== "stockout" && health.status !== "critical" && health.status !== "low") {
      continue;
    }

    const supplier = variant.supplierId ? supplierMap.get(variant.supplierId) : undefined;
    const supplierId = supplier?.id ?? "sup_unassigned";
    const supplierName = supplier?.name ?? "Proveedor por asignar";
    const leadTimeDays = supplier?.leadTimeDays ?? 4;

    const targetStock = Math.ceil((variant.targetCoverageDays + leadTimeDays) * Math.max(variant.avgDailySales, 0.5));
    const deficit = Math.max(variant.minOrderQty, targetStock - variant.stockQty);
    const recommendedQty = Math.max(variant.minOrderQty, Math.ceil(deficit / Math.max(1, variant.minOrderQty)) * Math.max(1, variant.minOrderQty));
    const lineCostCents = recommendedQty * variant.costCents;

    const existing = grouped.get(supplierId) ?? {
      supplierId,
      supplierName,
      leadTimeDays,
      totalCostCents: 0,
      urgency: "normal" as const,
      items: [],
    };

    existing.items.push({
      variantId: variant.id,
      sku: variant.sku,
      name: variant.name,
      currentStock: variant.stockQty,
      daysOfCoverage: health.daysOfCoverage,
      recommendedQty,
      unitCostCents: variant.costCents,
      lineCostCents,
    });
    existing.totalCostCents += lineCostCents;
    if (health.status === "stockout" || health.status === "critical") {
      existing.urgency = "critical";
    } else if (existing.urgency !== "critical") {
      existing.urgency = "high";
    }

    grouped.set(supplierId, existing);
  }

  return Array.from(grouped.values()).sort((a, b) => {
    const rank = { critical: 0, high: 1, normal: 2 };
    return rank[a.urgency] - rank[b.urgency] || b.totalCostCents - a.totalCostCents;
  });
}

export function detectDeadStockBundles(
  variants: ProductVariant[],
  minMarginPercent = 20,
  now: Date = new Date()
): DeadStockBundleSuggestion[] {
  const analyzed = variants
    .filter((v) => v.active)
    .map((variant) => ({ variant, health: classifyInventoryHealth(variant, now) }));

  const deadItems = analyzed
    .filter((item) => item.health.status === "dead_stock")
    .sort((a, b) => b.health.tiedCapitalCents - a.health.tiedCapitalCents);

  const anchors = analyzed
    .filter((item) => item.health.status === "healthy" && item.variant.avgDailySales >= 2)
    .sort((a, b) => b.variant.avgDailySales - a.variant.avgDailySales);

  const bestAnchor = anchors[0];
  if (!bestAnchor) return [];

  return deadItems.map(({ variant: dead, health }) => {
    const regularBundlePriceCents = dead.priceCents + bestAnchor.variant.priceCents;
    const totalCostCents = dead.costCents + bestAnchor.variant.costCents;

    // Try 15% promo first, fall back to 12% or 10% if needed to respect minMarginPercent
    let discountPercent = 15;
    for (const candidate of [15, 12, 10, 8]) {
      const promoPrice = Math.round(regularBundlePriceCents * (1 - candidate / 100));
      if (calculateMarginPercent(promoPrice, totalCostCents) >= minMarginPercent) {
        discountPercent = candidate;
        break;
      }
    }

    const promoBundlePriceCents = Math.round(regularBundlePriceCents * (1 - discountPercent / 100));
    const bundleMarginPercent = calculateMarginPercent(promoBundlePriceCents, totalCostCents);

    return {
      deadVariantId: dead.id,
      deadSku: dead.sku,
      deadName: dead.name,
      anchorVariantId: bestAnchor.variant.id,
      anchorSku: bestAnchor.variant.sku,
      anchorName: bestAnchor.variant.name,
      tiedCapitalCents: health.tiedCapitalCents,
      discountPercent,
      regularBundlePriceCents,
      promoBundlePriceCents,
      bundleMarginPercent,
      rationale: `${dead.name} lleva ${health.daysSinceLastSale} días sin venderse (${dead.stockQty} u. inmovilizadas). Empaquetarlo con ${bestAnchor.variant.name} (-${discountPercent}%) libera capital conservando ${bundleMarginPercent}% de margen bruto.`,
    };
  });
}
