import { useMemo, useState } from "react";
import type {
  DeadStockBundleSuggestion,
  InventoryHealthItem,
  ProductVariant,
  ReorderRecommendation,
} from "@autonomo/commerce-core";
import { AlertCircle, Boxes, PackagePlus, Sparkles, TrendingDown } from "lucide-react";
import { fmtMoney } from "../lib/format";
import { getCategoryVisual } from "./ProductArtwork";

interface InventoryViewProps {
  variants: ProductVariant[];
  health: InventoryHealthItem[];
  reorders: ReorderRecommendation[];
  deadBundles: DeadStockBundleSuggestion[];
  busyId: string | null;
  onAdjustStock: (variantId: string, delta: number) => Promise<void>;
  onEnrichCatalog: (rawInput: string) => Promise<string>;
}

const SAMPLE_PROMPTS = [
  "Café Etiopía Yirgacheffe 250g floral costo 7.20 venta 17.50 stock 14",
  "Leche de Almendras Barista 1L vegana costo 2.30 venta 5.40 stock 20",
  "Filtro Chemex x100 unidades papel natural costo 5.80 venta 13.90 stock 18",
];

export function InventoryView({
  variants,
  health,
  reorders,
  deadBundles,
  busyId,
  onAdjustStock,
  onEnrichCatalog,
}: InventoryViewProps) {
  const [filter, setFilter] = useState<"all" | "urgent" | "dead_stock" | "healthy">("all");
  const [rawInput, setRawInput] = useState("");
  const [creating, setCreating] = useState(false);
  const [agentFeedback, setAgentFeedback] = useState<string | null>(null);

  const healthById = useMemo(() => new Map(health.map((h) => [h.variantId, h])), [health]);

  const filtered = useMemo(() => {
    return variants.filter((v) => {
      const h = healthById.get(v.id);
      if (!h) return true;
      if (filter === "urgent") return h.status === "stockout" || h.status === "critical" || h.status === "low";
      if (filter === "dead_stock") return h.status === "dead_stock";
      if (filter === "healthy") return h.status === "healthy";
      return true;
    });
  }, [variants, healthById, filter]);

  const totalTiedCapital = health.reduce((s, h) => s + h.tiedCapitalCents, 0);
  const deadCapital = health
    .filter((h) => h.status === "dead_stock")
    .reduce((s, h) => s + h.tiedCapitalCents, 0);

  async function handleCreateSku(e: React.FormEvent) {
    e.preventDefault();
    if (!rawInput.trim() || creating) return;
    setCreating(true);
    setAgentFeedback(null);
    try {
      const notes = await onEnrichCatalog(rawInput.trim());
      setAgentFeedback(notes);
      setRawInput("");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Easy AI Product Creator (Zero Jargon) */}
      <section className="luxury-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-[11px] font-bold text-emerald-700">
              <Sparkles className="h-3.5 w-3.5" />
              Carga rápida con asistente
            </div>
            <h3 className="mt-2 text-base font-bold text-[var(--text-primary)]">
              Agrega un producto nuevo escribiendo en una línea
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Escribe nombre, costo, precio de venta y cantidad: el sistema crea código, categoría y
              lo deja listo para cobrar en caja y vender por WhatsApp.
            </p>
          </div>
          <div className="rounded-2xl bg-[var(--bg-elevated)] px-4 py-2.5 text-xs">
            <div className="text-[var(--text-muted)]">Dinero invertido en mercadería</div>
            <div className="mt-0.5 font-mono text-sm font-extrabold text-[var(--text-primary)]">
              {fmtMoney(totalTiedCapital)}{" "}
              <span className="font-sans text-[11px] font-semibold text-amber-700">
                ({fmtMoney(deadCapital)} sin movimiento)
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleCreateSku} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="Ej: Café Etiopía 250g costo 7.20 venta 17.50 stock 14"
            className="flex-1 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-emerald-600 focus:bg-[var(--bg-surface)]"
          />
          <button
            type="submit"
            disabled={creating || !rawInput.trim()}
            className="luxury-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-xs font-extrabold transition disabled:opacity-50"
          >
            <PackagePlus className="h-4 w-4" />
            {creating ? "Creando ficha..." : "Crear producto"}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap gap-2">
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setRawInput(sample)}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              Usar ejemplo: {sample.slice(0, 38)}...
            </button>
          ))}
        </div>

        {agentFeedback && (
          <div className="mt-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-700">
            {agentFeedback}
          </div>
        )}
      </section>

      {/* Reorder & Dead Stock Cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="luxury-card rounded-3xl p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-rose-700">
            <AlertCircle className="h-4 w-4" />
            Qué conviene pedir a proveedores ({reorders.length})
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Calculado según velocidad de venta y días que tarda cada proveedor en entregar.
          </p>
          <div className="mt-3.5 space-y-3">
            {reorders.map((r) => (
              <div
                key={r.supplierId}
                className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.04] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between font-bold text-[var(--text-primary)]">
                  <span>{r.supplierName}</span>
                  <span className="font-mono text-rose-700">{fmtMoney(r.totalCostCents)}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Demora de entrega: {r.leadTimeDays} días
                </div>
                <ul className="mt-2.5 space-y-1.5">
                  {r.items.map((item) => (
                    <li
                      key={item.variantId}
                      className="flex items-center justify-between rounded-lg bg-[var(--bg-surface)] px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {item.name}{" "}
                        <span className="text-[var(--text-muted)]">
                          (quedan {item.currentStock})
                        </span>
                      </span>
                      <span className="ml-2 shrink-0 font-mono font-bold text-rose-700">
                        Pedir +{item.recommendedQty} u.
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="luxury-card rounded-3xl p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-700">
            <TrendingDown className="h-4 w-4" />
            Mercadería sin movimiento · Combos para venderla ({deadBundles.length})
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Combina productos parados con tus más vendidos sin perder margen de ganancia.
          </p>
          <div className="mt-3.5 space-y-3">
            {deadBundles.map((b) => (
              <div
                key={b.deadVariantId}
                className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.05] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--text-primary)]">
                  <span>
                    {b.deadName} + {b.anchorName}
                  </span>
                  <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[11px] text-amber-900">
                    -{b.discountPercent}% · {fmtMoney(b.promoBundlePriceCents)}
                  </span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">{b.rationale}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Clean Stripe-Style Catalog Table */}
      <section className="luxury-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Boxes className="h-4 w-4 text-emerald-600" />
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Todos tus productos ({filtered.length})
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Todos" },
                { id: "urgent", label: "Por agotarse" },
                { id: "dead_stock", label: "Sin movimiento" },
                { id: "healthy", label: "Stock bien" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  filter === tab.id
                    ? "bg-[#121311] text-white"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <th className="pb-3 font-semibold">Producto</th>
                <th className="pb-3 font-semibold">Estado</th>
                <th className="pb-3 font-semibold">Disponible</th>
                <th className="pb-3 font-semibold">Precio y Ganancia</th>
                <th className="pb-3 text-right font-semibold">Ajustar Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filtered.map((v) => {
                const h = healthById.get(v.id);
                const art = getCategoryVisual(v.category);
                const ArtIcon = art.Icon;

                const statusBadge =
                  h?.status === "stockout"
                    ? "bg-rose-500/15 text-rose-700"
                    : h?.status === "critical"
                      ? "bg-rose-500/15 text-rose-700"
                      : h?.status === "low"
                        ? "bg-amber-500/15 text-amber-800"
                        : h?.status === "dead_stock"
                          ? "bg-violet-500/15 text-violet-700"
                          : "bg-emerald-500/15 text-emerald-700";
                const statusLabel =
                  h?.status === "stockout"
                    ? "Agotado"
                    : h?.status === "critical"
                      ? "Se acaba pronto"
                      : h?.status === "low"
                        ? "Stock bajo"
                        : h?.status === "dead_stock"
                          ? "Sin movimiento"
                          : "Stock bien";

                return (
                  <tr key={v.id} className="transition hover:bg-[var(--bg-elevated)]">
                    <td className="py-3.5 pr-3">
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${art.gradient} ${art.iconColor}`}
                        >
                          <ArtIcon className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="font-bold text-[var(--text-primary)]">{v.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {v.category} · Código {v.sku}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 pr-3">
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusBadge}`}>
                        {statusLabel}
                      </span>
                    </td>
                    <td className="py-3.5 pr-3 font-mono tabular-nums">
                      <div className="font-bold text-[var(--text-primary)]">{v.stockQty} u.</div>
                      <div className="font-sans text-[11px] text-[var(--text-muted)]">
                        {h && h.daysOfCoverage < 900
                          ? `Alcanza ~${h.daysOfCoverage} días`
                          : "Rotación lenta"}
                      </div>
                    </td>
                    <td className="py-3.5 pr-3 font-mono tabular-nums">
                      <div className="font-bold text-[var(--text-primary)]">
                        {fmtMoney(v.priceCents)}
                      </div>
                      <div className="font-sans text-[11px] font-semibold text-emerald-700">
                        Ganancia: {h?.marginPercent ?? 0}%
                      </div>
                    </td>
                    <td className="py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === v.id || v.stockQty <= 0}
                          onClick={() => onAdjustStock(v.id, -1)}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          disabled={busyId === v.id}
                          onClick={() => onAdjustStock(v.id, 5)}
                          className="luxury-btn-primary rounded-xl px-3 py-1.5 font-mono text-[11px] font-bold transition disabled:opacity-40"
                        >
                          +5
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
