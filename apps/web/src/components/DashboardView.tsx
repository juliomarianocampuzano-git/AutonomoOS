import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  HelpCircle,
  MessageSquare,
  Package,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BootstrapPayload } from "../lib/api";
import { fmtMoney, fmtShortDate, fmtShortTime } from "../lib/format";
import type { NavTab } from "./CommandPalette";

interface DashboardViewProps {
  data: BootstrapPayload;
  busyId: string | null;
  onNavigate: (tab: NavTab) => void;
  onDecideProposal: (id: string, decision: "approve" | "reject") => Promise<void>;
  onRunDailyCron: () => Promise<void>;
  onOpenGuide: () => void;
}

function humanAgentRole(agentName: string): string {
  switch (agentName) {
    case "inventory-agent":
      return "Encargado de Stock";
    case "sales-agent":
      return "Vendedor WhatsApp";
    case "cashflow-agent":
      return "Contador Predictivo";
    case "catalog-agent":
      return "Armador de Catálogo";
    default:
      return "Gerente Digital";
  }
}

function humanChannel(channel: string): { label: string; style: string } {
  switch (channel) {
    case "pos":
      return { label: "Mostrador", style: "bg-stone-500/15 text-[var(--text-primary)]" };
    case "whatsapp":
      return { label: "WhatsApp", style: "bg-emerald-500/15 text-emerald-700" };
    case "mcp_agent":
      return { label: "Compra vía IA", style: "bg-indigo-500/15 text-indigo-700" };
    default:
      return { label: channel, style: "bg-stone-500/15 text-[var(--text-secondary)]" };
  }
}

export function DashboardView({
  data,
  busyId,
  onNavigate,
  onDecideProposal,
  onRunDailyCron,
  onOpenGuide,
}: DashboardViewProps) {
  const pendingProposals = data.proposals.filter((p) => p.status === "pending");
  const totalRevenueCents = data.orders.reduce((s, o) => s + o.totalCents, 0);
  const totalMarginCents = data.orders.reduce((s, o) => s + o.grossMarginCents, 0);
  const grossMarginPct =
    totalRevenueCents > 0 ? Math.round((totalMarginCents / totalRevenueCents) * 100) : 52;
  const humanChatsCount = data.conversations.filter(
    (c) => c.assigneeMode === "human" && c.status !== "resolved"
  ).length;
  const criticalSkusCount = data.inventoryHealth.filter(
    (h) => h.status === "stockout" || h.status === "critical"
  ).length;
  const pendingImpact = pendingProposals.reduce(
    (s, p) => s + Math.max(0, p.estimatedImpactCents),
    0
  );

  // 14-day mini executive cashflow chart
  const chartData = data.cashflowForecast.days.slice(0, 14).map((d) => ({
    date: fmtShortDate(d.date),
    saldo: Number((d.endingBalanceCents / 100).toFixed(2)),
    evento: d.events.map((e) => e.description).join(", "),
  }));
  const safetyDollars = Number((data.store.autonomyPolicy.cashSafetyBufferCents / 100).toFixed(2));

  return (
    <div className="space-y-6">
      {/* Luxury Obsidian Morning Coffee Check Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-[#111210] p-6 text-[#F5F4F0] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.55)] sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl" />

        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>Tu negocio monitoreado en tiempo real · 5 asistentes activos</span>
            </div>
            <h2 className="font-editorial text-3xl leading-tight tracking-tight text-white sm:text-5xl">
              Buenos días, {data.store.name.split("—")[0]?.trim()}.
            </h2>
            <p className="text-sm leading-relaxed text-neutral-300 sm:text-base">
              {data.cashflowForecast.crunchDetected ? (
                <>
                  Tu prioridad de hoy: <strong className="text-white">liberar dinero</strong> antes
                  del <strong className="text-amber-300">{fmtShortDate(data.cashflowForecast.crunchDate!)}</strong>{" "}
                  y reponer <strong className="text-white">{criticalSkusCount} productos</strong> que
                  se están agotando.
                </>
              ) : (
                <>
                  Tu operación marcha fluida. Tienes{" "}
                  <strong className="text-white">{pendingProposals.length} decisiones preparadas</strong>{" "}
                  listas para aprobar con un toque.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate("pos")}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-400 px-5 py-3 text-xs font-extrabold text-neutral-950 shadow-sm transition hover:bg-emerald-300"
            >
              <ShoppingBag className="h-4 w-4" />
              Cobrar una Venta
            </button>
            <button
              type="button"
              onClick={onRunDailyCron}
              disabled={busyId === "cron"}
              className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/8 px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/15 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyId === "cron" ? "animate-spin" : ""}`} />
              {busyId === "cron" ? "Revisando negocio..." : "Actualizar diagnóstico"}
            </button>
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/10 px-3.5 py-3 text-xs font-medium text-neutral-300 transition hover:bg-white/10 hover:text-white"
            >
              <HelpCircle className="h-4 w-4" />
              ¿Cómo funciona?
            </button>
          </div>
        </div>

        {/* 3 Plain-Spanish Morning Coffee Check Cards */}
        <div className="relative mt-7 grid gap-3.5 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate("cashflow")}
            className="group rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left transition hover:border-emerald-400/40 hover:bg-white/[0.07]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-neutral-400">
              <span>Dinero en caja hoy</span>
              <ArrowUpRight className="h-4 w-4 text-emerald-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <div className="mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              {fmtMoney(data.store.currentCashBalanceCents)}
            </div>
            <p className="mt-2 text-xs text-neutral-400">
              Ventas recientes: <span className="font-semibold text-emerald-300">{fmtMoney(totalRevenueCents)}</span> ·
              Ganancia promedio <span className="font-semibold text-white">{grossMarginPct}%</span>
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate("approvals")}
            className="group rounded-2xl border border-amber-400/25 bg-amber-500/[0.08] p-5 text-left transition hover:border-amber-400/50 hover:bg-amber-500/[0.12]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-amber-200/90">
              <span>Listo para tu OK en 1 clic</span>
              <ArrowUpRight className="h-4 w-4 text-amber-300 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <div className="mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              {pendingProposals.length} {pendingProposals.length === 1 ? "decisión" : "decisiones"}
            </div>
            <p className="mt-2 text-xs text-amber-100/80">
              {pendingProposals.length > 0
                ? `Puede proteger o generar hasta +${fmtMoney(pendingImpact)} esta semana.`
                : "Todo aprobado. Tu equipo digital sigue operando tranquilo."}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate(humanChatsCount > 0 ? "inbox" : "inventory")}
            className="group rounded-2xl border border-rose-400/25 bg-rose-500/[0.08] p-5 text-left transition hover:border-rose-400/50 hover:bg-rose-500/[0.12]"
          >
            <div className="flex items-center justify-between text-xs font-medium text-rose-200/90">
              <span>Requiere tu atención</span>
              <ArrowUpRight className="h-4 w-4 text-rose-300 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
            <div className="mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              {criticalSkusCount} stock · {humanChatsCount} chat
            </div>
            <p className="mt-2 text-xs text-rose-100/80">
              {humanChatsCount > 0
                ? "Un cliente tiene un reclamo esperando tu respuesta en WhatsApp."
                : "Todos los chats de WhatsApp están siendo atendidos en automático."}
            </p>
          </button>
        </div>
      </section>

      {/* Main Executive Bento Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Decisions Ready to Approve + Mini Cashflow Chart */}
        <div className="space-y-6 lg:col-span-7">
          {/* Interactive Pending Approvals */}
          <section className="luxury-card rounded-3xl p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Decisiones preparadas para tu firma
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Nada de dinero ni descuentos importantes se aplica hasta que vos tocás{" "}
                  <strong>Aprobar ahora</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("approvals")}
                className="shrink-0 text-xs font-bold text-[var(--accent-emerald)] hover:underline"
              >
                Ver todas →
              </button>
            </div>

            {pendingProposals.length === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-emerald-500/30 bg-emerald-500/5 py-10 text-center">
                <CheckCircle2 className="h-9 w-9 text-emerald-600" />
                <p className="mt-2.5 text-sm font-bold text-[var(--text-primary)]">
                  ¡Bandeja al día! No tienes decisiones pendientes.
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Tu gerente digital sigue vigilando stock, WhatsApp y caja las 24 horas.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {pendingProposals.slice(0, 3).map((prop) => (
                  <div
                    key={prop.id}
                    className="luxury-tile rounded-2xl p-4 transition hover:border-[var(--border-strong)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-emerald)]">
                        <Sparkles className="h-3 w-3" />
                        Sugerido por {humanAgentRole(prop.agentName)}
                      </span>
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--accent-emerald)]">
                        Beneficio est.: +{fmtMoney(Math.abs(prop.estimatedImpactCents))}
                      </span>
                    </div>
                    <h4 className="mt-2.5 text-sm font-bold text-[var(--text-primary)]">
                      {prop.title}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {prop.summary}
                    </p>
                    <div className="mt-3.5 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === prop.id}
                        onClick={() => onDecideProposal(prop.id, "approve")}
                        className="luxury-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {busyId === prop.id ? "Aplicando..." : "Aprobar ahora"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === prop.id}
                        onClick={() => onDecideProposal(prop.id, "reject")}
                        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                      >
                        Ahora no
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Mini 14-Day Recharts Cashflow Preview */}
          <section className="luxury-card rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
                  <Wallet className="h-4 w-4 text-emerald-600" />
                  ¿Alcanza la plata los próximos 14 días?
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Curva proyectada según tus ventas promedio y vencimientos agendados
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("cashflow")}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                Ver proyección 30 días →
              </button>
            </div>

            <div className="mt-4 h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="dashCashGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: "#8a8c85" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#8a8c85" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111210",
                      border: "1px solid rgba(255,255,255,0.12)",
                      borderRadius: "14px",
                      color: "#fff",
                      fontSize: "12px",
                    }}
                    formatter={(value: number) => [`$${value.toLocaleString("es-AR")}`, "Saldo estimado"]}
                  />
                  <ReferenceLine
                    y={safetyDollars}
                    stroke="#e11d48"
                    strokeDasharray="5 5"
                    label={{
                      value: `Colchón $${safetyDollars}`,
                      position: "insideTopRight",
                      fill: "#e11d48",
                      fontSize: 11,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="saldo"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fill="url(#dashCashGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        {/* Right 5 cols: Quick Action Shortcuts + Latest Sales Ledger */}
        <div className="space-y-6 lg:col-span-5">
          {/* Quick Shortcuts */}
          <section className="luxury-card rounded-3xl p-5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Accesos rápidos del día</h3>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate("pos")}
                className="luxury-tile flex flex-col items-start gap-2 rounded-2xl p-3.5 text-left transition hover:border-emerald-500/50"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-[var(--accent-emerald)]">
                  <ShoppingBag className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">Nueva venta</div>
                  <div className="text-[11px] text-[var(--text-muted)]">Funciona sin internet</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("inbox")}
                className="luxury-tile flex flex-col items-start gap-2 rounded-2xl p-3.5 text-left transition hover:border-sky-500/50"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500">
                  <MessageSquare className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">WhatsApp 24/7</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {humanChatsCount > 0 ? `${humanChatsCount} esperando ayuda` : "Todo en automático"}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("inventory")}
                className="luxury-tile flex flex-col items-start gap-2 rounded-2xl p-3.5 text-left transition hover:border-amber-500/50"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-[var(--accent-amber)]">
                  <Package className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">Cargar producto</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {criticalSkusCount} por agotarse
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate("cashflow")}
                className="luxury-tile flex flex-col items-start gap-2 rounded-2xl p-3.5 text-left transition hover:border-rose-500/50"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 text-[var(--accent-rose)]">
                  {data.cashflowForecast.crunchDetected ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <TrendingUp className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">Subir factura</div>
                  <div className="text-[11px] text-[var(--text-muted)]">Lectura automática</div>
                </div>
              </button>
            </div>
          </section>

          {/* Latest Sales Ledger (Stripe Style) */}
          <section className="luxury-card rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Últimas ventas</h3>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {data.orders.length} registradas
              </span>
            </div>
            <div className="mt-3 divide-y divide-[var(--border-hairline)]">
              {data.orders.slice(0, 6).map((ord) => {
                const ch = humanChannel(ord.channel);
                return (
                  <div key={ord.id} className="flex items-center justify-between py-3 text-xs">
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-bold text-[var(--text-primary)]">
                          {ord.customerName}
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${ch.style}`}>
                          {ch.label}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        Ticket {ord.orderNumber} · {ord.items.reduce((s, i) => s + i.qty, 0)} producto(s)
                        {ord.offlineCreated ? " · Sincronizado" : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                        {fmtMoney(ord.totalCents)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {fmtShortTime(ord.createdAt)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
