import { describe, expect, it } from "vitest";
import {
  buildReorderRecommendations,
  calculateCartTotals,
  calculateDaysOfCoverage,
  classifyInventoryHealth,
  computeAgentReadinessScore,
  detectDeadStockBundles,
  evaluateAutonomyDecision,
  projectCashflow30Days,
  validateDiscountGuardrail,
  type CashflowMovement,
  type ProductVariant,
  type Supplier,
} from "../src/index.js";

const now = new Date("2026-12-19T12:00:00.000Z");

const sampleSupplier: Supplier = {
  id: "sup_1",
  storeId: "store_1",
  name: "Tostadores del Sur",
  contactName: "Martín",
  whatsapp: "+5491100001111",
  email: "pedidos@tostadores.test",
  leadTimeDays: 3,
  paymentTerms: "15 días",
};

const sampleVariants: ProductVariant[] = [
  {
    id: "v_hot",
    storeId: "store_1",
    sku: "CAF-ESP-250",
    name: "Café Colombia Huila 250g",
    category: "Café en grano",
    description: "Tueste medio con notas a caramelo, cacao y mandarina fresca.",
    supplierId: "sup_1",
    costCents: 650,
    priceCents: 1450,
    stockQty: 5,
    reorderPoint: 12,
    targetCoverageDays: 14,
    minOrderQty: 10,
    avgDailySales: 4.5,
    lastSoldAt: "2026-12-19T09:00:00.000Z",
    ucpAttributes: { origin: "Colombia", roast: "Medium", weightGrams: 250, grind: "Whole bean" },
    agentReadyScore: 100,
    active: true,
  },
  {
    id: "v_anchor",
    storeId: "store_1",
    sku: "CAF-BRA-250",
    name: "Café Brasil Santos 250g",
    category: "Café en grano",
    description: "Clásico balanceado de cuerpo cremoso ideal para espresso diario.",
    supplierId: "sup_1",
    costCents: 500,
    priceCents: 1200,
    stockQty: 42,
    reorderPoint: 15,
    targetCoverageDays: 14,
    minOrderQty: 10,
    avgDailySales: 5,
    lastSoldAt: "2026-12-19T11:00:00.000Z",
    ucpAttributes: { origin: "Brasil", roast: "Medium-Dark", weightGrams: 250 },
    agentReadyScore: 95,
    active: true,
  },
  {
    id: "v_dead",
    storeId: "store_1",
    sku: "ACC-PRE-350",
    name: "Prensa Francesa Cobre 350ml",
    category: "Accesorios",
    description: "Prensa de vidrio borosilicato con marco acabado cobre.",
    supplierId: "sup_1",
    costCents: 1600,
    priceCents: 3200,
    stockQty: 14,
    reorderPoint: 3,
    targetCoverageDays: 30,
    minOrderQty: 4,
    avgDailySales: 0.08,
    lastSoldAt: "2026-10-15T10:00:00.000Z",
    ucpAttributes: { material: "Borosilicato", capacityMl: 350 },
    agentReadyScore: 90,
    active: true,
  },
];

describe("commerce-core pricing & guardrails", () => {
  it("computes integer-cent cart totals with discount and tax", () => {
    const calc = calculateCartTotals(
      [
        { variant: sampleVariants[0]!, qty: 2 },
        { variant: sampleVariants[1]!, qty: 1 },
      ],
      10,
      0.21
    );
    expect(calc.subtotalCents).toBe(4100);
    expect(calc.discountCents).toBe(410);
    expect(calc.taxCents).toBe(Math.round(3690 * 0.21));
    expect(calc.totalCents).toBe(3690 + calc.taxCents);
    expect(calc.grossMarginCents).toBe(3690 - 1800);
  });

  it("blocks discount violating minimum margin guardrail", () => {
    const res = validateDiscountGuardrail(1000, 750, 15, 20);
    expect(res.allowed).toBe(false);
    expect(res.resultingMarginPercent).toBeLessThan(20);
  });
});

describe("commerce-core inventory & dead stock", () => {
  it("classifies critical, healthy, and dead stock correctly", () => {
    expect(calculateDaysOfCoverage(5, 4.5)).toBe(1.1);
    expect(classifyInventoryHealth(sampleVariants[0]!, now).status).toBe("critical");
    expect(classifyInventoryHealth(sampleVariants[1]!, now).status).toBe("healthy");
    expect(classifyInventoryHealth(sampleVariants[2]!, now).status).toBe("dead_stock");
  });

  it("builds grouped reorder drafts respecting MOQ and lead time", () => {
    const recs = buildReorderRecommendations(sampleVariants, [sampleSupplier], now);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.urgency).toBe("critical");
    expect(recs[0]!.items[0]!.sku).toBe("CAF-ESP-250");
    expect(recs[0]!.items[0]!.recommendedQty).toBeGreaterThanOrEqual(70);
  });

  it("pairs dead stock with top-selling anchor while preserving margin", () => {
    const bundles = detectDeadStockBundles(sampleVariants, 20, now);
    expect(bundles).toHaveLength(1);
    expect(bundles[0]!.deadSku).toBe("ACC-PRE-350");
    expect(bundles[0]!.anchorSku).toBe("CAF-BRA-250");
    expect(bundles[0]!.bundleMarginPercent).toBeGreaterThanOrEqual(20);
  });
});

describe("commerce-core cashflow & autonomy", () => {
  it("detects upcoming cash crunch before safety buffer breach", () => {
    const movements: CashflowMovement[] = [
      {
        id: "m1",
        storeId: "store_1",
        type: "outflow",
        status: "scheduled",
        category: "Alquiler",
        description: "Alquiler local mensual",
        amountCents: 220_000,
        dueDate: "2026-12-24",
      },
    ];
    const forecast = projectCashflow30Days({
      startingBalanceCents: 200_000,
      movements,
      avgDailySalesCents: 25_000,
      safetyBufferCents: 150_000,
      startDate: now,
    });
    expect(forecast.crunchDetected).toBe(true);
    expect(forecast.crunchDate).toBe("2026-12-24");
    expect(forecast.alerts.length).toBeGreaterThan(0);
  });

  it("enforces graduated autonomy rules", () => {
    expect(evaluateAutonomyDecision({ actionType: "stock_check" }).autonomyLevel).toBe("auto_executed");
    expect(
      evaluateAutonomyDecision({ actionType: "purchase_order", purchaseCostCents: 50_000 }).autonomyLevel
    ).toBe("pending_approval");
    expect(
      evaluateAutonomyDecision({
        actionType: "bundle_discount",
        discountPercent: 15,
        resultingMarginPercent: 35,
      }).autonomyLevel
    ).toBe("pending_approval");
    expect(computeAgentReadinessScore(sampleVariants[0]!)).toBe(100);
  });
});
