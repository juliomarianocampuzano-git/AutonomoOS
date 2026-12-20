import type { AutonomyLevel, AutonomyPolicy, ProposalActionType, RiskLevel } from "./types.js";
import { DEFAULT_AUTONOMY_POLICY } from "./types.js";

export interface AutonomyEvaluationInput {
  actionType: ProposalActionType;
  discountPercent?: number;
  resultingMarginPercent?: number;
  purchaseCostCents?: number;
  priceDeltaPercent?: number;
  confidence?: number;
  policy?: AutonomyPolicy;
}

export interface AutonomyEvaluationResult {
  autonomyLevel: AutonomyLevel;
  riskLevel: RiskLevel;
  reason: string;
}

export function evaluateAutonomyDecision(input: AutonomyEvaluationInput): AutonomyEvaluationResult {
  const policy = input.policy ?? DEFAULT_AUTONOMY_POLICY;

  switch (input.actionType) {
    case "faq_reply":
    case "stock_check":
    case "catalog_enrichment":
    case "abandoned_cart_reminder":
      return {
        autonomyLevel: "auto_executed",
        riskLevel: "low",
        reason: "Acción operativa segura y reversible dentro de límites preautorizados.",
      };

    case "cashflow_alert": {
      const confidence = input.confidence ?? 1;
      if (confidence >= policy.minInvoiceConfidence) {
        return {
          autonomyLevel: "auto_executed",
          riskLevel: "low",
          reason: `Alerta/registro de caja con alta confianza (${Math.round(confidence * 100)}%).`,
        };
      }
      return {
        autonomyLevel: "pending_approval",
        riskLevel: "medium",
        reason: `Confianza de lectura (${Math.round(confidence * 100)}%) inferior al umbral (${Math.round(policy.minInvoiceConfidence * 100)}%). Requiere confirmación.`,
      };
    }

    case "bundle_discount": {
      const discount = input.discountPercent ?? 0;
      const margin = input.resultingMarginPercent ?? 0;
      if (discount <= policy.maxAutoDiscountPercent && margin >= policy.minMarginPercent) {
        return {
          autonomyLevel: "auto_executed",
          riskLevel: "low",
          reason: `Descuento (${discount}%) y margen (${margin}%) dentro del rango autónomo.`,
        };
      }
      return {
        autonomyLevel: "pending_approval",
        riskLevel: "medium",
        reason: `Descuento del ${discount}% supera el límite auto (${policy.maxAutoDiscountPercent}%) o impacta margen (${margin}%). Requiere aprobación en 1 clic.`,
      };
    }

    case "price_adjustment": {
      const delta = Math.abs(input.priceDeltaPercent ?? 0);
      const margin = input.resultingMarginPercent ?? 100;
      if (delta <= policy.maxAutoPriceDeltaPercent && margin >= policy.minMarginPercent) {
        return {
          autonomyLevel: "auto_executed",
          riskLevel: "low",
          reason: `Ajuste de precio (${delta}%) dentro de banda segura.`,
        };
      }
      return {
        autonomyLevel: "pending_approval",
        riskLevel: "high",
        reason: `Cambio de precio de ${delta}% excede el umbral automático (${policy.maxAutoPriceDeltaPercent}%).`,
      };
    }

    case "purchase_order": {
      const cost = input.purchaseCostCents ?? 0;
      if (cost <= policy.maxAutoPurchaseCents && cost > 0) {
        return {
          autonomyLevel: "auto_executed",
          riskLevel: "medium",
          reason: "Orden de compra dentro del monto preaprobado.",
        };
      }
      return {
        autonomyLevel: "pending_approval",
        riskLevel: "high",
        reason: "Compromiso de compra a proveedor: requiere aprobación en 1 clic del dueño.",
      };
    }

    case "whatsapp_campaign":
      return {
        autonomyLevel: "pending_approval",
        riskLevel: "high",
        reason: "Campaña saliente masiva: requiere aprobación humana para proteger reputación y evitar spam.",
      };
  }
}
