import type { ProductVariant, Store } from "./types.js";

export interface UcpProductOffer {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  price: {
    amount: number;
    currency: string;
    cents: number;
  };
  availability: "InStock" | "LowStock" | "OutOfStock";
  stockQty: number;
  attributes: Record<string, string | number | boolean>;
  agentReadyScore: number;
  jsonLd: Record<string, unknown>;
}

export function computeAgentReadinessScore(variant: ProductVariant): number {
  let score = 0;
  if (variant.sku.trim().length >= 3) score += 15;
  if (variant.name.trim().length >= 6) score += 15;
  if (variant.description.trim().length >= 30) score += 25;
  if (variant.category.trim().length >= 3) score += 10;
  if (variant.priceCents > 0) score += 15;
  const attrCount = Object.keys(variant.ucpAttributes).length;
  score += Math.min(20, attrCount * 5);
  return Math.min(100, score);
}

export function toUcpProduct(variant: ProductVariant, store: Store): UcpProductOffer {
  const availability: UcpProductOffer["availability"] =
    variant.stockQty <= 0
      ? "OutOfStock"
      : variant.stockQty <= variant.reorderPoint
        ? "LowStock"
        : "InStock";

  const amount = Number((variant.priceCents / 100).toFixed(2));

  return {
    id: variant.id,
    sku: variant.sku,
    name: variant.name,
    category: variant.category,
    description: variant.description,
    price: {
      amount,
      currency: store.currency,
      cents: variant.priceCents,
    },
    availability,
    stockQty: variant.stockQty,
    attributes: variant.ucpAttributes,
    agentReadyScore: computeAgentReadinessScore(variant),
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Product",
      sku: variant.sku,
      name: variant.name,
      category: variant.category,
      description: variant.description,
      offers: {
        "@type": "Offer",
        priceCurrency: store.currency,
        price: amount,
        availability:
          availability === "OutOfStock"
            ? "https://schema.org/OutOfStock"
            : "https://schema.org/InStock",
        seller: {
          "@type": "Organization",
          name: store.name,
        },
      },
    },
  };
}

export function toUcpStoreManifest(store: Store, mcpEndpointUrl: string) {
  return {
    protocol: "ucp/2026-01",
    merchant_of_record: store.name,
    store_id: store.id,
    currency: store.currency,
    locale: store.locale,
    timezone: store.timezone,
    capabilities: [
      "catalog.search",
      "inventory.realtime_check",
      "cart.create_order",
      "policy.read",
    ],
    transports: {
      mcp: {
        endpoint: mcpEndpointUrl,
        protocolVersion: "2025-03-26",
      },
    },
    policies: {
      opening_hours: store.openingHours,
      returns: store.returnPolicy,
      shipping: store.shippingPolicy,
      address: store.address,
    },
    payment_methods: ["card", "qr", "transfer", "ap2_mandate"],
  };
}
