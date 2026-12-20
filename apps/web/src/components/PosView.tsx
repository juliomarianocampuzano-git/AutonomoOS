import { useMemo, useState } from "react";
import {
  calculateCartTotals,
  type CreateOrderInput,
  type PaymentMethod,
  type ProductVariant,
} from "@autonomo/commerce-core";
import { motion } from "framer-motion";
import {
  Banknote,
  CheckCircle2,
  CloudOff,
  CreditCard,
  Landmark,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { QueuedPosOrder } from "../lib/offlineDb";
import { fmtMoney } from "../lib/format";
import { getCategoryVisual } from "./ProductArtwork";

interface PosViewProps {
  variants: ProductVariant[];
  taxRate: number;
  maxAutoDiscountPercent: number;
  isOffline: boolean;
  queuedOrders: QueuedPosOrder[];
  syncingQueue: boolean;
  onToggleSimOffline: () => void;
  onSubmitPosOrder: (
    input: CreateOrderInput,
    itemSummary: string,
    estimatedTotalCents: number
  ) => Promise<void>;
  onSyncQueue: () => Promise<void>;
}

export function PosView({
  variants,
  taxRate,
  maxAutoDiscountPercent,
  isOffline,
  queuedOrders,
  syncingQueue,
  onToggleSimOffline,
  onSubmitPosOrder,
  onSyncQueue,
}: PosViewProps) {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Todos");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("qr");
  const [discountPercent, setDiscountPercent] = useState(0);
  const [customerName, setCustomerName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receiptMsg, setReceiptMsg] = useState<string | null>(null);

  const queuedQtyByVariant = useMemo(() => {
    const map: Record<string, number> = {};
    for (const q of queuedOrders) {
      for (const item of q.items) {
        map[item.variantId] = (map[item.variantId] ?? 0) + item.qty;
      }
    }
    return map;
  }, [queuedOrders]);

  const categories = useMemo(
    () => ["Todos", ...Array.from(new Set(variants.map((v) => v.category)))],
    [variants]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variants.filter((v) => {
      if (selectedCategory !== "Todos" && v.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.sku.toLowerCase().includes(q) ||
        (v.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [variants, search, selectedCategory]);

  const lineRequests = useMemo(() => {
    const out: Array<{ variant: ProductVariant; qty: number }> = [];
    for (const [variantId, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const variant = variants.find((v) => v.id === variantId);
      if (variant) out.push({ variant, qty });
    }
    return out;
  }, [cart, variants]);

  const totals = useMemo(
    () => calculateCartTotals(lineRequests, discountPercent, taxRate),
    [lineRequests, discountPercent, taxRate]
  );

  function availableStock(v: ProductVariant): number {
    return Math.max(0, v.stockQty - (queuedQtyByVariant[v.id] ?? 0));
  }

  function addToCart(v: ProductVariant) {
    const avail = availableStock(v);
    const current = cart[v.id] ?? 0;
    if (current + 1 > avail) return;
    setCart((prev) => ({ ...prev, [v.id]: current + 1 }));
    setReceiptMsg(null);
  }

  function updateQty(variantId: string, delta: number) {
    const v = variants.find((item) => item.id === variantId);
    if (!v) return;
    const avail = availableStock(v);
    setCart((prev) => {
      const next = Math.min(avail, Math.max(0, (prev[variantId] ?? 0) + delta));
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[variantId];
        return copy;
      }
      return { ...prev, [variantId]: next };
    });
  }

  async function handleCheckout() {
    if (lineRequests.length === 0 || submitting) return;
    setSubmitting(true);
    setReceiptMsg(null);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? `pos-${crypto.randomUUID()}`
          : `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const summary = lineRequests.map((l) => `${l.qty}x ${l.variant.name}`).join(", ");
      await onSubmitPosOrder(
        {
          idempotencyKey,
          channel: "pos",
          customerName: customerName.trim() || "Cliente Mostrador",
          paymentMethod,
          discountPercent,
          offlineCreated: isOffline,
          createdAt: new Date().toISOString(),
          items: lineRequests.map((l) => ({ variantId: l.variant.id, qty: l.qty })),
        },
        summary,
        totals.totalCents
      );
      setCart({});
      setDiscountPercent(0);
      setCustomerName("");
      setReceiptMsg(
        isOffline
          ? `¡Venta guardada en tu equipo (${fmtMoney(totals.totalCents)})! Se enviará sola cuando vuelva internet.`
          : `¡Listo! Cobro registrado (${fmtMoney(totals.totalCents)}) y stock actualizado.`
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Calm Connectivity Banner (Zero Jargon) */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
          isOffline
            ? "border-amber-400/50 bg-amber-500/12 text-amber-900"
            : "border-emerald-500/30 bg-emerald-500/10 text-emerald-900"
        }`}
      >
        <div className="flex items-center gap-3 text-xs sm:text-sm">
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-xl ${
              isOffline ? "bg-amber-500/20 text-amber-800" : "bg-emerald-500/20 text-emerald-700"
            }`}
          >
            {isOffline ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
          </span>
          <div>
            <div className="font-bold text-[var(--text-primary)]">
              {isOffline
                ? "Sin internet — Tu caja sigue cobrando normalmente"
                : "Caja conectada · Todo se guarda en tiempo real"}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              {queuedOrders.length > 0
                ? `${queuedOrders.length} venta(s) guardada(s) en tu equipo esperando reconexión`
                : "Aunque se corte el Wi-Fi del local, nunca pierdes una venta."}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSimOffline}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)] transition hover:bg-[var(--bg-subtle)]"
          >
            <CloudOff className="h-3.5 w-3.5" />
            {isOffline ? "Reconectar ahora" : "Probar sin internet"}
          </button>
          {queuedOrders.length > 0 && !isOffline && (
            <button
              type="button"
              disabled={syncingQueue}
              onClick={onSyncQueue}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingQueue ? "animate-spin" : ""}`} />
              Subir pendientes ({queuedOrders.length})
            </button>
          )}
        </div>
      </div>

      {receiptMsg && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{receiptMsg}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Visual Shopify-Style Product Grid */}
        <div className="space-y-4 lg:col-span-8">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto por nombre o escanear código de barras..."
              className="luxury-card w-full rounded-2xl py-3 pl-11 pr-4 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-emerald-600"
            />
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                  selectedCategory === cat
                    ? "bg-[#121311] text-white shadow-xs"
                    : "luxury-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
            {filtered.map((v) => {
              const avail = availableStock(v);
              const inCart = cart[v.id] ?? 0;
              const disabled = avail <= 0 || inCart >= avail;
              const art = getCategoryVisual(v.category);
              const ArtIcon = art.Icon;

              return (
                <motion.button
                  key={v.id}
                  type="button"
                  whileTap={disabled ? undefined : { scale: 0.97 }}
                  disabled={disabled}
                  onClick={() => addToCart(v)}
                  className={`group overflow-hidden rounded-2xl border text-left transition ${
                    avail <= 0
                      ? "cursor-not-allowed border-[var(--border-hairline)] bg-[var(--bg-subtle)] opacity-55"
                      : inCart > 0
                        ? "border-emerald-500 bg-[var(--bg-surface)] ring-2 ring-emerald-500/20"
                        : "luxury-card hover:border-[var(--border-strong)]"
                  }`}
                >
                  {/* Visual Category Header */}
                  <div
                    className={`relative flex h-20 items-center justify-between bg-gradient-to-br px-3.5 ${art.gradient}`}
                  >
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${art.iconBg} ${art.iconColor}`}
                    >
                      <ArtIcon className="h-5 w-5" />
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        avail <= 0
                          ? "bg-rose-600 text-white"
                          : avail <= v.reorderPoint
                            ? "bg-amber-500 text-white"
                            : "bg-white/90 text-stone-800"
                      }`}
                    >
                      {avail <= 0 ? "Agotado" : `${avail} disp.`}
                    </span>
                    {inCart > 0 && (
                      <span className="absolute -bottom-3 right-3 flex h-7 min-w-7 items-center justify-center rounded-full bg-emerald-600 px-2 font-mono text-xs font-extrabold text-white shadow-md">
                        {inCart}
                      </span>
                    )}
                  </div>

                  {/* Product Info */}
                  <div className="p-3.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {v.category}
                    </div>
                    <h4 className="mt-1 line-clamp-2 min-h-[2.4rem] text-xs font-bold leading-snug text-[var(--text-primary)] sm:text-sm">
                      {v.name}
                    </h4>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="font-mono text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                        {fmtMoney(v.priceCents)}
                      </span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] transition group-hover:bg-emerald-600 group-hover:text-white">
                        <Plus className="h-4 w-4" />
                      </span>
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Right: Clean Checkout Register */}
        <div className="space-y-4 lg:col-span-4">
          <div className="luxury-card sticky top-20 rounded-3xl p-5">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3.5">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Pedido actual</h3>
              </div>
              {lineRequests.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart({})}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Limpiar
                </button>
              )}
            </div>

            {lineRequests.length === 0 ? (
              <div className="py-12 text-center">
                <ShoppingBag className="mx-auto h-8 w-8 text-[var(--text-muted)] opacity-40" />
                <p className="mt-2 text-xs font-medium text-[var(--text-muted)]">
                  Toca los productos para agregarlos a la venta.
                </p>
              </div>
            ) : (
              <div className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
                {lineRequests.map(({ variant, qty }) => (
                  <div
                    key={variant.id}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-elevated)] p-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {variant.name}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)]">
                        {fmtMoney(variant.priceCents)} c/u
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateQty(variant.id, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQty(variant.id, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 space-y-3.5 border-t border-[var(--border-hairline)] pt-4">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nombre del cliente (opcional)"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-emerald-600"
              />

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Descuento en mostrador
                  </span>
                  <span className="font-mono font-bold text-[var(--text-primary)]">
                    {discountPercent}%{" "}
                    <span className="font-sans text-[10px] font-normal text-[var(--text-muted)]">
                      (máx. {maxAutoDiscountPercent}%)
                    </span>
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxAutoDiscountPercent}
                  step={5}
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Number(e.target.value))}
                  className="mt-1.5 w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  ¿Cómo paga el cliente?
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "qr", label: "QR / Billetera", icon: QrCode },
                      { id: "card", label: "Tarjeta", icon: CreditCard },
                      { id: "cash", label: "Efectivo", icon: Banknote },
                      { id: "transfer", label: "Transferencia", icon: Landmark },
                    ] as const
                  ).map((pm) => {
                    const Icon = pm.icon;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                          paymentMethod === pm.id
                            ? "border-[#121311] bg-[#121311] text-white"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {pm.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5 rounded-2xl bg-[var(--bg-elevated)] p-3.5 text-xs">
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{fmtMoney(totals.subtotalCents)}</span>
                </div>
                {totals.discountCents > 0 && (
                  <div className="flex justify-between font-medium text-emerald-700">
                    <span>Descuento ({discountPercent}%)</span>
                    <span className="font-mono tabular-nums">-{fmtMoney(totals.discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Impuestos ({Math.round(taxRate * 100)}%)</span>
                  <span className="font-mono tabular-nums">{fmtMoney(totals.taxCents)}</span>
                </div>
                <div className="flex justify-between border-t border-[var(--border-hairline)] pt-2 text-base font-extrabold text-[var(--text-primary)]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{fmtMoney(totals.totalCents)}</span>
                </div>
                <div className="flex justify-between text-[11px] font-medium text-emerald-700">
                  <span>Tu ganancia en esta venta</span>
                  <span className="font-mono font-bold tabular-nums">
                    +{fmtMoney(totals.grossMarginCents)} ({totals.grossMarginPercent}%)
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={lineRequests.length === 0 || submitting}
                onClick={handleCheckout}
                className="w-full rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:shadow-none"
              >
                {submitting
                  ? "Registrando venta..."
                  : isOffline
                    ? `Guardar sin internet (${fmtMoney(totals.totalCents)})`
                    : `Cobrar ${fmtMoney(totals.totalCents)}`}
              </button>
            </div>
          </div>

          {queuedOrders.length > 0 && (
            <div className="rounded-3xl border border-amber-400/50 bg-amber-500/10 p-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-amber-900">
                  Ventas guardadas sin internet ({queuedOrders.length})
                </h4>
                {!isOffline && (
                  <button
                    type="button"
                    disabled={syncingQueue}
                    onClick={onSyncQueue}
                    className="rounded-lg bg-amber-800 px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    Subir ahora
                  </button>
                )}
              </div>
              <div className="mt-2.5 space-y-2">
                {queuedOrders.map((q) => (
                  <div
                    key={q.idempotencyKey}
                    className="flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  >
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {q.itemSummary}
                    </span>
                    <span className="ml-2 shrink-0 font-mono font-bold text-emerald-700">
                      {fmtMoney(q.estimatedTotalCents)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
