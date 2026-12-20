import { useState } from "react";
import type { AgentProposal, AutonomyPolicy } from "@autonomo/commerce-core";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { fmtMoney, fmtShortTime } from "../lib/format";

interface ApprovalsViewProps {
  proposals: AgentProposal[];
  policy: AutonomyPolicy;
  busyId: string | null;
  onDecide: (id: string, decision: "approve" | "reject") => Promise<void>;
  onRunAudit: () => Promise<void>;
}

function roleLabel(agentName: string): string {
  switch (agentName) {
    case "inventory-agent":
      return "Encargado de Stock";
    case "sales-agent":
      return "Vendedor WhatsApp";
    case "cashflow-agent":
      return "Contador Predictivo";
    default:
      return "Gerente Digital";
  }
}

export function ApprovalsView({
  proposals,
  policy,
  busyId,
  onDecide,
  onRunAudit,
}: ApprovalsViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const pending = proposals.filter((p) => p.status === "pending");
  const resolved = proposals.filter((p) => p.status !== "pending");

  return (
    <div className="space-y-6">
      {/* Calm Safety Explanation Banner */}
      <section className="luxury-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Vos siempre tenés el control de tu dinero
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Tu equipo digital atiende consultas y ordena el catálogo solo, pero{" "}
                <strong>siempre te pide permiso en 1 clic</strong> antes de hacer pedidos a
                proveedores, activar descuentos mayores al {policy.maxAutoDiscountPercent}% o enviar
                mensajes masivos por WhatsApp.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyId === "audit"}
            onClick={onRunAudit}
            className="luxury-btn-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold transition disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busyId === "audit" ? "animate-spin" : ""}`} />
            {busyId === "audit" ? "Buscando mejoras..." : "Buscar nuevas oportunidades"}
          </button>
        </div>
      </section>

      {/* Pending Decisions */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Esperando tu decisión ({pending.length})
          </h3>
        </div>

        {pending.length === 0 ? (
          <div className="luxury-card rounded-3xl p-12 text-center">
            <Sparkles className="mx-auto h-9 w-9 text-emerald-600" />
            <h4 className="mt-3 text-base font-bold text-[var(--text-primary)]">
              ¡Excelente! No queda nada pendiente.
            </h4>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Cuando detectemos un producto por agotarse o una oportunidad de venta, aparecerá aquí
              lista para aprobar.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pending.map((prop) => {
              const expanded = expandedId === prop.id;
              return (
                <article key={prop.id} className="luxury-card rounded-3xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#121311] px-3 py-1 text-[11px] font-bold text-white">
                        {roleLabel(prop.agentName)}
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                          prop.riskLevel === "high"
                            ? "bg-amber-500/15 text-amber-800"
                            : "bg-sky-500/15 text-sky-800"
                        }`}
                      >
                        {prop.riskLevel === "high" ? "Decisión importante" : "Mejora sugerida"}
                      </span>
                    </div>
                    <div className="rounded-xl bg-emerald-500/12 px-3 py-1 font-mono text-xs font-extrabold tabular-nums text-emerald-700">
                      Impacto estimado: {prop.estimatedImpactCents >= 0 ? "+" : ""}
                      {fmtMoney(prop.estimatedImpactCents)}
                    </div>
                  </div>

                  <h4 className="mt-3.5 text-lg font-bold tracking-tight text-[var(--text-primary)]">
                    {prop.title}
                  </h4>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">{prop.summary}</p>

                  <div className="luxury-tile mt-3.5 rounded-2xl p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    <span className="font-bold text-[var(--text-primary)]">¿Por qué te lo recomendamos? </span>
                    {prop.rationale}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        disabled={busyId === prop.id}
                        onClick={() => onDecide(prop.id, "approve")}
                        className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {busyId === prop.id ? "Ejecutando..." : "Sí, aprobar y ejecutar"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === prop.id}
                        onClick={() => onDecide(prop.id, "reject")}
                        className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        Descartar
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : prop.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {expanded ? "Ocultar detalle técnico" : "Ver detalle técnico"}
                      {expanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {expanded && (
                    <pre className="mt-4 overflow-x-auto rounded-2xl bg-[#111210] p-4 font-mono text-[11px] text-emerald-200">
                      {JSON.stringify(prop.payload, null, 2)}
                    </pre>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Executed History */}
      {resolved.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Historial de decisiones ({resolved.length})
          </h3>
          <div className="space-y-2.5">
            {resolved.map((prop) => (
              <div
                key={prop.id}
                className="luxury-card flex flex-col justify-between gap-2 rounded-2xl p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        prop.status === "executed"
                          ? "bg-emerald-500/15 text-emerald-700"
                          : "bg-stone-500/15 text-[var(--text-secondary)]"
                      }`}
                    >
                      {prop.status === "executed" ? "Aprobada y aplicada" : "Descartada"}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">
                      {roleLabel(prop.agentName)}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-[var(--text-primary)]">{prop.title}</div>
                  {prop.executionResult && (
                    <div className="mt-0.5 text-xs font-medium text-emerald-700">
                      {prop.executionResult}
                    </div>
                  )}
                </div>
                <div className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                  {prop.executedAt ? fmtShortTime(prop.executedAt) : fmtShortTime(prop.createdAt)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
