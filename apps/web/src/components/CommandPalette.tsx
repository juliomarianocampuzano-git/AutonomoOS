import { useEffect, useMemo, useState } from "react";
import type { Contact, ProductVariant } from "@autonomo/commerce-core";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Boxes,
  MessageSquare,
  Moon,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";
import { fmtMoney } from "../lib/format";

export type NavTab = "dashboard" | "pos" | "approvals" | "inventory" | "cashflow" | "inbox" | "agents";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  variants: ProductVariant[];
  contacts: Contact[];
  darkMode: boolean;
  isOffline: boolean;
  onNavigate: (tab: NavTab) => void;
  onToggleDark: () => void;
  onToggleOffline: () => void;
  onOpenGuide: () => void;
}

export function CommandPalette({
  open,
  onClose,
  variants,
  contacts,
  darkMode,
  isOffline,
  onNavigate,
  onToggleDark,
  onToggleOffline,
  onOpenGuide,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const quickActions = useMemo(
    () => [
      {
        id: "act_pos",
        label: "Cobrar una venta en mostrador",
        hint: "Abre la caja rápida táctil",
        icon: ShoppingBag,
        run: () => onNavigate("pos"),
      },
      {
        id: "act_approvals",
        label: "Revisar decisiones listas para aprobar",
        hint: "Órdenes de compra, combos y avisos VIP",
        icon: ShieldCheck,
        run: () => onNavigate("approvals"),
      },
      {
        id: "act_cashflow",
        label: "Ver si alcanza el dinero este mes",
        hint: "Proyección 30 días y escáner de boletas",
        icon: Wallet,
        run: () => onNavigate("cashflow"),
      },
      {
        id: "act_inbox",
        label: "Abrir chats de WhatsApp y clientes",
        hint: "Ver quién necesita respuesta humana",
        icon: MessageSquare,
        run: () => onNavigate("inbox"),
      },
      {
        id: "act_inv",
        label: "Agregar un producto nuevo con IA",
        hint: "Productos y control de stock",
        icon: Boxes,
        run: () => onNavigate("inventory"),
      },
      {
        id: "act_guide",
        label: "Ver guía rápida: ¿Cómo funciona AutonomoOS?",
        hint: "Explicación simple en 4 pasos",
        icon: Sparkles,
        run: () => onOpenGuide(),
      },
      {
        id: "act_theme",
        label: darkMode ? "Cambiar a tema claro editorial" : "Cambiar a tema oscuro Obsidian",
        hint: "Adapta la pantalla a la luz de tu local",
        icon: darkMode ? Sun : Moon,
        run: () => onToggleDark(),
      },
      {
        id: "act_offline",
        label: isOffline ? "Reconectar caja a internet" : "Probar caja sin internet (Modo Offline)",
        hint: "Simula un corte de Wi-Fi sin perder ventas",
        icon: WifiOff,
        run: () => onToggleOffline(),
      },
    ],
    [darkMode, isOffline, onNavigate, onOpenGuide, onToggleDark, onToggleOffline]
  );

  const q = query.trim().toLowerCase();
  const filteredActions = quickActions.filter(
    (a) => !q || a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)
  );
  const filteredProducts = q
    ? variants
        .filter((v) => v.name.toLowerCase().includes(q) || v.sku.toLowerCase().includes(q))
        .slice(0, 4)
    : [];
  const filteredContacts = q
    ? contacts
        .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
        .slice(0, 3)
    : [];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-16 backdrop-blur-xs sm:pt-24"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="luxury-card w-full max-w-xl overflow-hidden rounded-2xl"
          >
            <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-4 py-3.5">
              <Search className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar producto, cliente o acción rápida..."
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
              />
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] space-y-4 overflow-y-auto p-3">
              {filteredProducts.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Productos en tu tienda
                  </div>
                  <div className="space-y-1">
                    {filteredProducts.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onNavigate("inventory");
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-[var(--bg-subtle)]"
                      >
                        <div>
                          <div className="font-semibold text-[var(--text-primary)]">{v.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Stock disponible: {v.stockQty} u.
                          </div>
                        </div>
                        <span className="font-mono font-bold text-emerald-600">
                          {fmtMoney(v.priceCents)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {filteredContacts.length > 0 && (
                <div>
                  <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Clientes
                  </div>
                  <div className="space-y-1">
                    {filteredContacts.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          onNavigate("inbox");
                          onClose();
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-[var(--bg-subtle)]"
                      >
                        <div>
                          <div className="font-semibold text-[var(--text-primary)]">{c.name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{c.phone}</div>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                          {c.ordersCount} pedidos
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Acciones rápidas
                </div>
                <div className="space-y-1">
                  {filteredActions.map((act) => {
                    const Icon = act.icon;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          act.run();
                          onClose();
                        }}
                        className="group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition hover:bg-[var(--bg-subtle)]"
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)]">
                            <Icon className="h-4 w-4" />
                          </span>
                          <div>
                            <div className="text-xs font-semibold text-[var(--text-primary)]">
                              {act.label}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">{act.hint}</div>
                          </div>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
