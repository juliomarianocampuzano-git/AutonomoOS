import type { OrderItem, ProductVariant } from "./types.js";

export interface CartCalculation {
  items: OrderItem[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  totalCostCents: number;
  grossMarginCents: number;
  grossMarginPercent: number;
}

export function calculateMarginPercent(priceCents: number, costCents: number): number {
  if (priceCents <= 0) return 0;
  return Number((((priceCents - costCents) / priceCents) * 100).toFixed(2));
}

export function calculateCartTotals(
  lineRequests: Array<{ variant: ProductVariant; qty: number }>,
  discountPercent = 0,
  taxRate = 0
): CartCalculation {
  const safeDiscount = Math.max(0, Math.min(100, discountPercent));
  const safeTaxRate = Math.max(0, Math.min(0.5, taxRate));

  const items: OrderItem[] = lineRequests.map(({ variant, qty }) => {
    const lineTotalCents = variant.priceCents * qty;
    return {
      variantId: variant.id,
      sku: variant.sku,
      name: variant.name,
      qty,
      unitPriceCents: variant.priceCents,
      unitCostCents: variant.costCents,
      lineTotalCents,
    };
  });

  const subtotalCents = items.reduce((acc, item) => acc + item.lineTotalCents, 0);
  const totalCostCents = items.reduce((acc, item) => acc + item.unitCostCents * item.qty, 0);
  const discountCents = Math.round((subtotalCents * safeDiscount) / 100);
  const netSubtotalCents = Math.max(0, subtotalCents - discountCents);
  const taxCents = Math.round(netSubtotalCents * safeTaxRate);
  const totalCents = netSubtotalCents + taxCents;
  const grossMarginCents = netSubtotalCents - totalCostCents;
  const grossMarginPercent =
    netSubtotalCents > 0 ? Number(((grossMarginCents / netSubtotalCents) * 100).toFixed(2)) : 0;

  return {
    items,
    subtotalCents,
    discountCents,
    taxCents,
    totalCents,
    totalCostCents,
    grossMarginCents,
    grossMarginPercent,
  };
}

export function validateDiscountGuardrail(
  priceCents: number,
  costCents: number,
  discountPercent: number,
  minMarginPercent: number
): { allowed: boolean; resultingPriceCents: number; resultingMarginPercent: number; reason?: string } {
  const resultingPriceCents = Math.round(priceCents * (1 - discountPercent / 100));
  const resultingMarginPercent = calculateMarginPercent(resultingPriceCents, costCents);

  if (resultingMarginPercent < minMarginPercent) {
    return {
      allowed: false,
      resultingPriceCents,
      resultingMarginPercent,
      reason: `El descuento del ${discountPercent}% reduce el margen a ${resultingMarginPercent}%, por debajo del piso mínimo (${minMarginPercent}%).`,
    };
  }

  return {
    allowed: true,
    resultingPriceCents,
    resultingMarginPercent,
  };
}

export function formatCurrencyCents(cents: number, currency = "USD", locale = "es-AR"): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
