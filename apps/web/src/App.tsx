import { useCallback, useEffect, useState } from "react";
import type { CreateOrderInput, ProductVariant } from "@autonomo/commerce-core";
import { AnimatePresence, motion } from "framer-motion";
import {
  Boxes,
  HelpCircle,
  LayoutDashboard,
  MessageSquare,
  Moon,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Wallet,
  Wifi,
  WifiOff,
} from "lucide-react";
import { AgentsMcpView } from "./components/AgentsMcpView";
import { ApprovalsView } from "./components/ApprovalsView";
import { CashflowView } from "./components/CashflowView";
import { CommandPalette, type NavTab } from "./components/CommandPalette";
import { DashboardView } from "./components/DashboardView";
import { InboxView } from "./components/InboxView";
import { InventoryView } from "./components/InventoryView";
import { PosView } from "./components/PosView";
import { WelcomeGuideModal } from "./components/WelcomeGuideModal";
import { autonomoApi, type BootstrapPayload } from "./lib/api";
import {
  cacheCatalogOffline,
  enqueueOfflinePosOrder,
  listQueuedPosOrders,
  loadCachedCatalog,
  removeQueuedPosOrders,
  type QueuedPosOrder,
} from "./lib/offlineDb";

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [offlineCatalog, setOfflineCatalog] = useState<ProductVariant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [darkMode, setDarkMode] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [browserOffline, setBrowserOffline] = useState<boolean>(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [simOffline, setSimOffline] = useState<boolean>(false);
  const [queuedOrders, setQueuedOrders] = useState<QueuedPosOrder[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  const isOffline = browserOffline || simOffline;

  // Toggle theme-dark class cleanly on document root
  useEffect(() => {
    document.documentElement.classList.toggle("theme-dark", darkMode);
  }, [darkMode]);

  // Always start cleanly at the top when switching main sections
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [activeTab]);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") {
        setPaletteOpen(false);
        setGuideOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4200);
  }, []);

  const refreshQueue = useCallback(async () => {
    const q = await listQueuedPosOrders();
    setQueuedOrders(q);
    return q;
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const payload = await autonomoApi.bootstrap();
      setData(payload);
      setOfflineCatalog(payload.variants);
      setError(null);
      await cacheCatalogOffline(payload.variants);
    } catch (err) {
      const cached = await loadCachedCatalog();
      if (cached.length > 0) setOfflineCatalog(cached);
      setError(err instanceof Error ? err.message : "No se pudo conectar con el servidor local");
    } finally {
      setLoading(false);
    }
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (isOffline) return;
    const pending = await listQueuedPosOrders();
    if (pending.length === 0) return;

    setSyncingQueue(true);
    try {
      const res = await autonomoApi.syncPosBatch(
        pending.map(({ queuedAt: _q, estimatedTotalCents: _t, itemSummary: _s, ...order }) => order)
      );
      const okKeys = res.results.filter((r) => r.ok).map((r) => r.idempotencyKey);
      await removeQueuedPosOrders(okKeys);
      await refreshQueue();
      await loadBootstrap();
      showToast(`¡Sincronizado! ${res.syncedCount} venta(s) offline cargada(s) correctamente.`);
    } catch (err) {
      showToast(
        err instanceof Error ? `Error al sincronizar: ${err.message}` : "Error sincronizando ventas"
      );
    } finally {
      setSyncingQueue(false);
    }
  }, [isOffline, loadBootstrap, refreshQueue, showToast]);

  useEffect(() => {
    void loadBootstrap();
    void refreshQueue();
  }, [loadBootstrap, refreshQueue]);

  useEffect(() => {
    const onOnline = () => setBrowserOffline(false);
    const onOffline = () => setBrowserOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOffline && queuedOrders.length > 0 && !syncingQueue) {
      void syncOfflineQueue();
    }
  }, [isOffline, queuedOrders.length, syncingQueue, syncOfflineQueue]);

  async function handleSubmitPosOrder(
    input: CreateOrderInput,
    itemSummary: string,
    estimatedTotalCents: number
  ) {
    if (isOffline) {
      await enqueueOfflinePosOrder({
        ...input,
        offlineCreated: true,
        queuedAt: new Date().toISOString(),
        estimatedTotalCents,
        itemSummary,
      });
      await refreshQueue();
      showToast("Venta guardada en tu equipo. Se subirá sola al reconectar.");
      return;
    }

    try {
      const res = await autonomoApi.createOrder(input);
      await loadBootstrap();
      showToast(`¡Venta ${res.order.orderNumber} cobrada y stock actualizado!`);
    } catch (err) {
      const isNetworkDrop = err instanceof TypeError || !navigator.onLine;
      if (isNetworkDrop) {
        await enqueueOfflinePosOrder({
          ...input,
          offlineCreated: true,
          queuedAt: new Date().toISOString(),
          estimatedTotalCents,
          itemSummary,
        });
        await refreshQueue();
        showToast("Se cortó internet: venta resguardada en tu equipo.");
      } else {
        showToast(err instanceof Error ? err.message : "No se pudo completar el cobro");
        throw err;
      }
    }
  }

  async function handleDecideProposal(id: string, decision: "approve" | "reject") {
    setBusyId(id);
    try {
      const res = await autonomoApi.decideProposal(id, decision);
      await loadBootstrap();
      showToast(
        decision === "approve"
          ? `¡Aprobado! ${res.proposal.executionResult ?? res.proposal.title}`
          : "Decisión descartada."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunDailyCron() {
    setBusyId("cron");
    try {
      await autonomoApi.runDailyCron();
      await loadBootstrap();
      showToast("Diagnóstico del negocio actualizado.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunAudit() {
    setBusyId("audit");
    try {
      const res = await autonomoApi.runInventoryAudit();
      await loadBootstrap();
      showToast(
        res.newProposals.length > 0
          ? `Se prepararon ${res.newProposals.length} nuevas decisiones para tu aprobación.`
          : "Stock y combos revisados: todo está al día."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdjustStock(variantId: string, delta: number) {
    setBusyId(variantId);
    try {
      await autonomoApi.adjustStock(variantId, delta);
      await loadBootstrap();
      showToast(`Stock actualizado (${delta > 0 ? `+${delta}` : delta}).`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleEnrichCatalog(rawInput: string) {
    const res = await autonomoApi.enrichCatalog(rawInput);
    await loadBootstrap();
    showToast(`Producto "${res.variant.name}" agregado a tu tienda.`);
    return `¡Listo! Producto ${res.variant.name} creado (código ${res.variant.sku}) y disponible en caja.`;
  }

  async function handleScanInvoice(params: {
    rawText: string;
    imageBase64?: string;
    mimeType?: string;
  }) {
    const res = await autonomoApi.scanInvoice(params);
    await loadBootstrap();
    showToast(
      res.autonomyLevel === "auto_executed"
        ? `Factura de ${res.extracted.vendor} agendada en Mi Dinero.`
        : "Factura enviada a 'Por Aprobar' para confirmar monto."
    );
    return res;
  }

  async function handleSendMessage(
    conversationId: string,
    payload: { sender: "customer" | "human"; content: string; mediaType?: "text" | "audio" }
  ) {
    const res = await autonomoApi.sendMessage(conversationId, payload);
    await loadBootstrap();
    if (res.aiResult?.escalatedToHuman) {
      showToast("Tu asistente detectó un reclamo y te derivó el chat.");
    } else if (res.aiResult?.replied) {
      showToast("Tu asistente respondió al cliente consultando stock real.");
    }
  }

  async function handleSetHandoff(conversationId: string, mode: "ai" | "human") {
    await autonomoApi.setHandoff(conversationId, mode);
    await loadBootstrap();
    showToast(
      mode === "human" ? "Ahora respondes vos este chat." : "Chat en respuesta automática 24/7."
    );
  }

  async function handleResolveConversation(conversationId: string) {
    await autonomoApi.resolveConversation(conversationId);
    await loadBootstrap();
    showToast("Chat marcado como resuelto.");
  }

  async function handleResetDemo() {
    setBusyId("reset");
    try {
      await autonomoApi.resetDemo();
      await loadBootstrap();
      showToast("Negocio de ejemplo restaurado al estado inicial.");
    } finally {
      setBusyId(null);
    }
  }

  const pendingApprovals = data?.proposals.filter((p) => p.status === "pending").length ?? 0;
  const urgentSkus =
    data?.inventoryHealth.filter((h) => h.status === "stockout" || h.status === "critical")
      .length ?? 0;
  const humanChats =
    data?.conversations.filter((c) => c.assigneeMode === "human" && c.status !== "resolved")
      .length ?? 0;

  const navGroups: Array<{
    title: string;
    items: Array<{
      id: NavTab;
      label: string;
      shortLabel: string;
      subtitle: string;
      icon: typeof LayoutDashboard;
      badge?: number;
      badgeTone?: "amber" | "rose";
    }>;
  }> = [
    {
      title: "Operación diaria",
      items: [
        {
          id: "dashboard",
          label: "Inicio",
          shortLabel: "Inicio",
          subtitle: "Resumen de tu negocio en 10 segundos",
          icon: LayoutDashboard,
        },
        {
          id: "pos",
          label: "Cobrar (Caja)",
          shortLabel: "Cobrar",
          subtitle: "Mostrador rápido — funciona incluso sin internet",
          icon: ShoppingBag,
          badge: queuedOrders.length || undefined,
          badgeTone: "amber",
        },
        {
          id: "approvals",
          label: "Por Aprobar",
          shortLabel: "Aprobar",
          subtitle: "Decisiones listas para tu visto bueno en 1 clic",
          icon: ShieldCheck,
          badge: pendingApprovals || undefined,
          badgeTone: "amber",
        },
      ],
    },
    {
      title: "Tu comercio",
      items: [
        {
          id: "inventory",
          label: "Productos y Stock",
          shortLabel: "Stock",
          subtitle: "Precios, ganancias y mercadería por reponer",
          icon: Boxes,
          badge: urgentSkus || undefined,
          badgeTone: "rose",
        },
        {
          id: "cashflow",
          label: "Mi Dinero",
          shortLabel: "Dinero",
          subtitle: "Proyección a 30 días y lectura automática de facturas",
          icon: Wallet,
        },
        {
          id: "inbox",
          label: "WhatsApp y Clientes",
          shortLabel: "Chats",
          subtitle: "Mensajes atendidos 24/7 y ficha de cada cliente",
          icon: MessageSquare,
          badge: humanChats || undefined,
          badgeTone: "rose",
        },
      ],
    },
    {
      title: "Automatización",
      items: [
        {
          id: "agents",
          label: "Piloto Automático",
          shortLabel: "Equipo",
          subtitle: "Enciende o pausa a tus asistentes digitales",
          icon: Sparkles,
        },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const currentNav = allNavItems.find((n) => n.id === activeTab) ?? allNavItems[0]!;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:flex">
      {/* Desktop Luxury Sidebar (Mercury / Linear Inspired) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-72 lg:shrink-0 lg:flex-col lg:border-r lg:border-[var(--border-hairline)] lg:bg-[var(--bg-surface)]">
        <div className="p-5">
          {/* Brand Signature */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#111210] text-emerald-400 shadow-sm">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold tracking-tight text-[var(--text-primary)]">
                  AutonomoOS
                </div>
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  Tu Gerente Digital
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? "Modo claro" : "Modo oscuro"}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)]"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          {/* Store Pill */}
          <div className="luxury-tile mt-4 rounded-2xl p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                {data?.store.name.split("—")[0]?.trim() ?? "Casa Brava"}
              </span>
              <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-emerald)]">
                Demo Viva
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span
                className={`h-2 w-2 rounded-full ${isOffline ? "bg-amber-500" : "bg-emerald-500"}`}
              />
              <span>{isOffline ? "Trabajando sin internet" : "En línea · Todo protegido"}</span>
            </div>
          </div>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 space-y-5 overflow-y-auto px-4 pb-4">
          {navGroups.map((group) => (
            <div key={group.title}>
              <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">
                {group.title}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition ${
                        active
                          ? "luxury-nav-active shadow-xs"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            active
                              ? "bg-emerald-400 text-neutral-950"
                              : item.badgeTone === "rose"
                                ? "bg-rose-500/15 text-[var(--accent-rose)]"
                                : "bg-amber-500/20 text-[var(--accent-amber)]"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Utility Actions */}
        <div className="space-y-2 border-t border-[var(--border-hairline)] p-4">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500/15 py-2.5 text-xs font-bold text-[var(--accent-emerald)] transition hover:bg-emerald-500/25"
          >
            <HelpCircle className="h-4 w-4" />
            ¿Qué es esto? Guía rápida
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSimOffline((v) => !v)}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-[11px] font-semibold transition ${
                isOffline
                  ? "border-amber-400 bg-amber-500/15 text-amber-800"
                  : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              }`}
            >
              {isOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
              {isOffline ? "Reconectar" : "Sin red"}
            </button>
            <button
              type="button"
              disabled={busyId === "reset"}
              onClick={handleResetDemo}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-hairline)] py-2 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reiniciar
            </button>
          </div>
        </div>
      </aside>

      {/* Main Canvas */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-10">
        {/* Top Glassmorphic Executive Header */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/88 px-4 py-3 backdrop-blur-md sm:px-7">
          <div className="min-w-0">
            <h1 className="truncate text-base font-extrabold tracking-tight text-[var(--text-primary)] sm:text-lg">
              {currentNav.label}
            </h1>
            <p className="hidden text-xs text-[var(--text-muted)] sm:block">
              {currentNav.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Command Search Trigger (Ctrl+K) */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:inline-flex"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Buscar producto, cliente o acción...</span>
              <kbd className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              title="¿Cómo funciona?"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-emerald-700 transition hover:bg-[var(--bg-subtle)] lg:hidden"
            >
              <HelpCircle className="h-4 w-4" />
              Guía
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] lg:hidden"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {queuedOrders.length > 0 && (
              <button
                type="button"
                onClick={() => (isOffline ? setSimOffline(false) : void syncOfflineQueue())}
                className="rounded-full bg-amber-500/20 px-3 py-1.5 font-mono text-[11px] font-bold text-amber-900"
              >
                {queuedOrders.length} sin subir
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadBootstrap()}
              title="Actualizar datos"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </header>

        {/* Live Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="mx-4 mt-3 flex items-center justify-between rounded-2xl bg-[#111210] px-4 py-3 text-xs font-semibold text-white shadow-lg sm:mx-7"
            >
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="ml-4 text-neutral-400 hover:text-white"
              >
                ✕
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Animated Main View Container */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-7">
          {loading && !data ? (
            <div className="flex h-72 flex-col items-center justify-center gap-2 text-sm font-medium text-[var(--text-muted)]">
              <Sparkles className="h-6 w-6 animate-pulse text-emerald-600" />
              <span>Preparando tu negocio...</span>
            </div>
          ) : error && !data && offlineCatalog.length === 0 ? (
            <div className="luxury-card rounded-3xl p-8 text-center">
              <p className="text-base font-bold text-rose-700">No pudimos conectar con tu tienda</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{error}</p>
              <button
                type="button"
                onClick={() => void loadBootstrap()}
                className="mt-4 rounded-xl bg-[#121311] px-5 py-2.5 text-xs font-bold text-white"
              >
                Reintentar conexión
              </button>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
              >
                {activeTab === "dashboard" && data && (
                  <DashboardView
                    data={data}
                    busyId={busyId}
                    onNavigate={setActiveTab}
                    onDecideProposal={handleDecideProposal}
                    onRunDailyCron={handleRunDailyCron}
                    onOpenGuide={() => setGuideOpen(true)}
                  />
                )}

                {activeTab === "pos" && (
                  <PosView
                    variants={data?.variants ?? offlineCatalog}
                    taxRate={data?.store.taxRate ?? 0.21}
                    maxAutoDiscountPercent={data?.store.autonomyPolicy.maxAutoDiscountPercent ?? 10}
                    isOffline={isOffline}
                    queuedOrders={queuedOrders}
                    syncingQueue={syncingQueue}
                    onToggleSimOffline={() => setSimOffline((v) => !v)}
                    onSubmitPosOrder={handleSubmitPosOrder}
                    onSyncQueue={syncOfflineQueue}
                  />
                )}

                {activeTab === "approvals" && data && (
                  <ApprovalsView
                    proposals={data.proposals}
                    policy={data.store.autonomyPolicy}
                    busyId={busyId}
                    onDecide={handleDecideProposal}
                    onRunAudit={handleRunAudit}
                  />
                )}

                {activeTab === "inventory" && data && (
                  <InventoryView
                    variants={data.variants}
                    health={data.inventoryHealth}
                    reorders={data.reorderRecommendations}
                    deadBundles={data.deadStockBundles}
                    busyId={busyId}
                    onAdjustStock={handleAdjustStock}
                    onEnrichCatalog={handleEnrichCatalog}
                  />
                )}

                {activeTab === "cashflow" && data && (
                  <CashflowView
                    balanceCents={data.store.currentCashBalanceCents}
                    forecast={data.cashflowForecast}
                    movements={data.cashflowMovements}
                    purchaseOrders={data.purchaseOrders}
                    onScanInvoice={handleScanInvoice}
                  />
                )}

                {activeTab === "inbox" && data && (
                  <InboxView
                    conversations={data.conversations}
                    contacts={data.contacts}
                    onSendMessage={handleSendMessage}
                    onSetHandoff={handleSetHandoff}
                    onResolve={handleResolveConversation}
                  />
                )}

                {activeTab === "agents" && data && (
                  <AgentsMcpView
                    auditLogs={data.auditLogs}
                    dbMode={data.mode}
                    onAfterMcpOrder={loadBootstrap}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-7 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 px-1 py-1.5 backdrop-blur-md lg:hidden">
        {allNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold ${
                active ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? "stroke-[2.5]" : ""}`} />
              <span className="truncate">{item.shortLabel}</span>
              {item.badge !== undefined && (
                <span className="absolute right-1 top-0 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Modals: Command Palette & Guided Onboarding */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        variants={data?.variants ?? offlineCatalog}
        contacts={data?.contacts ?? []}
        darkMode={darkMode}
        isOffline={isOffline}
        onNavigate={setActiveTab}
        onToggleDark={() => setDarkMode((d) => !d)}
        onToggleOffline={() => setSimOffline((v) => !v)}
        onOpenGuide={() => setGuideOpen(true)}
      />
      <WelcomeGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onJump={setActiveTab}
      />
    </div>
  );
}

export default App;
