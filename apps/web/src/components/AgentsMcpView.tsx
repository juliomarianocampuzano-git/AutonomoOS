import { useState } from "react";
import type { AgentAuditLog } from "@autonomo/commerce-core";
import {
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Globe,
  MessageSquare,
  Play,
  Sparkles,
  Terminal,
  Wallet,
} from "lucide-react";
import { autonomoApi, MCP_BASE_URL } from "../lib/api";
import { fmtShortTime } from "../lib/format";

interface AgentsMcpViewProps {
  auditLogs: AgentAuditLog[];
  dbMode: "mock" | "neon";
  onAfterMcpOrder: () => Promise<void>;
}

const DIGITAL_TEAM = [
  {
    id: "sales",
    title: "Vendedor WhatsApp 24/7",
    subtitle: "Atiende clientes al instante",
    mode: "Automático · Deriva reclamos",
    description:
      "Responde preguntas de stock, precios y envíos en menos de 1 segundo. Si nota un cliente molesto o un reclamo, se frena y te avisa.",
    icon: MessageSquare,
    color: "bg-emerald-500/15 text-emerald-700",
  },
  {
    id: "inventory",
    title: "Encargado de Stock y Compras",
    subtitle: "Cuida que nunca falte mercadería",
    mode: "Prepara pedidos · Vos aprobás",
    description:
      "Calcula para cuántos días te alcanza cada producto, arma pedidos a proveedores y sugiere combos para vender mercadería parada.",
    icon: Boxes,
    color: "bg-amber-500/15 text-amber-700",
  },
  {
    id: "cashflow",
    title: "Contador Predictivo",
    subtitle: "Anticipa vencimientos y caja",
    mode: "Lee facturas · Alerta a 30 días",
    description:
      "Escanea boletas y facturas de proveedores por foto, proyecta tu saldo del mes y te avisa antes de quedarte corto de dinero.",
    icon: Wallet,
    color: "bg-sky-500/15 text-sky-700",
  },
  {
    id: "catalog",
    title: "Armador de Catálogo",
    subtitle: "Ordena precios y descripciones",
    mode: "Automático",
    description:
      "Convierte cualquier nota rápida en un producto prolijo con código, margen de ganancia calculado y listo para vender en todos tus canales.",
    icon: Sparkles,
    color: "bg-violet-500/15 text-violet-700",
  },
  {
    id: "storefront",
    title: "Vidriera para Compradores con IA",
    subtitle: "Visible en ChatGPT, Gemini y Perplexity",
    mode: "Conexión abierta activa",
    description:
      "Publica tu stock y precios reales en formato estándar para que cuando la gente le pida a su IA comprar cerca, encuentren tu negocio.",
    icon: Globe,
    color: "bg-indigo-500/15 text-indigo-700",
  },
];

function humanAuditActor(name: string): string {
  switch (name) {
    case "sales-agent":
      return "Vendedor WhatsApp";
    case "inventory-agent":
      return "Encargado de Stock";
    case "cashflow-agent":
      return "Contador Predictivo";
    case "catalog-agent":
      return "Armador de Catálogo";
    case "mcp-gateway":
      return "Vidriera IA";
    default:
      return "Gerente Digital";
  }
}

export function AgentsMcpView({ auditLogs, dbMode, onAfterMcpOrder }: AgentsMcpViewProps) {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({
    sales: true,
    inventory: true,
    cashflow: true,
    catalog: true,
    storefront: true,
  });
  const [showTechDrawer, setShowTechDrawer] = useState(false);
  const [mcpOutput, setMcpOutput] = useState<string>(
    "// Pulsa un botón arriba para probar el protocolo MCP (JSON-RPC 2.0) o /.well-known/ucp en vivo."
  );
  const [running, setRunning] = useState<string | null>(null);

  const activeCount = Object.values(enabled).filter(Boolean).length;

  async function runAction(key: string, fn: () => Promise<unknown>, refreshAfter = false) {
    setRunning(key);
    try {
      const res = await fn();
      setMcpOutput(JSON.stringify(res, null, 2));
      if (refreshAfter) await onAfterMcpOrder();
    } catch (err) {
      setMcpOutput(
        JSON.stringify(
          {
            error: err instanceof Error ? err.message : "Error conectando al servidor MCP",
            hint: `Verifica que el servicio esté activo en ${MCP_BASE_URL}`,
          },
          null,
          2
        )
      );
    } finally {
      setRunning(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Human-Friendly Digital Team Cards with ON/OFF Switches */}
      <section className="luxury-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Tu equipo digital en piloto automático
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Enciende o pausa cada asistente con un toque. Funciona 24/7 con costo de servidores $0/mes.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {activeCount} de {DIGITAL_TEAM.length} encendidos
          </span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DIGITAL_TEAM.map((member) => {
            const Icon = member.icon;
            const isOn = Boolean(enabled[member.id]);
            return (
              <div
                key={member.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  isOn
                    ? "border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
                    : "border-dashed border-[var(--border-hairline)] bg-[var(--bg-subtle)] opacity-65"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${member.color}`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isOn}
                      onClick={() =>
                        setEnabled((prev) => ({ ...prev, [member.id]: !prev[member.id] }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                        isOn ? "bg-emerald-600" : "bg-stone-400"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition ${
                          isOn ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">
                    {member.title}
                  </h3>
                  <div className="text-[11px] font-semibold text-emerald-700">
                    {member.subtitle}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {member.description}
                  </p>
                </div>
                <div className="mt-3.5 border-t border-[var(--border-hairline)] pt-2.5 text-[11px] font-medium text-[var(--text-muted)]">
                  Regla: {member.mode}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Plain-Spanish Activity History */}
      <section className="luxury-card rounded-3xl p-5 sm:p-6">
        <h3 className="text-base font-bold text-[var(--text-primary)]">
          Qué hizo tu equipo automáticamente ({auditLogs.length})
        </h3>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Registro transparente de cada mensaje respondido, boleta leída o sugerencia creada
        </p>
        <div className="mt-4 space-y-2.5">
          {auditLogs.slice(0, 8).map((log) => (
            <div
              key={log.id}
              className="flex flex-col justify-between gap-2 rounded-2xl bg-[var(--bg-elevated)] p-3.5 text-xs sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[var(--text-primary)]">
                    {humanAuditActor(log.agentName)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      log.autonomyDecision === "auto_executed"
                        ? "bg-emerald-500/15 text-emerald-700"
                        : "bg-amber-500/15 text-amber-800"
                    }`}
                  >
                    {log.autonomyDecision === "auto_executed"
                      ? "Hecho en automático"
                      : "Enviado a tu aprobación"}
                  </span>
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">{log.summary}</p>
              </div>
              <div className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                {fmtShortTime(log.createdAt)}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Collapsible Developer / Technical Zone (Hidden by Default for Non-Technical Owners!) */}
      <section className="luxury-card overflow-hidden rounded-3xl">
        <button
          type="button"
          onClick={() => setShowTechDrawer((v) => !v)}
          className="flex w-full items-center justify-between px-6 py-4 text-left transition hover:bg-[var(--bg-elevated)]"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-primary)]">
              <Cpu className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                Conexiones avanzadas para desarrolladores (MCP / UCP / API)
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                Opcional · Prueba cómo asistentes externos (Gemini, Claude, ChatGPT) consultan tu
                catálogo y crean pedidos · Base activa: {dbMode.toUpperCase()}
              </div>
            </div>
          </div>
          {showTechDrawer ? (
            <ChevronUp className="h-5 w-5 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-5 w-5 text-[var(--text-muted)]" />
          )}
        </button>

        {showTechDrawer && (
          <div className="border-t border-[var(--border-hairline)] p-5 sm:p-6">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={running !== null}
                onClick={() => runAction("ucp", () => autonomoApi.fetchUcpManifest())}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#121311] px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                GET /.well-known/ucp
              </button>
              <button
                type="button"
                disabled={running !== null}
                onClick={() => runAction("tools", () => autonomoApi.callMcpRpc("tools/list"))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                <Terminal className="h-3.5 w-3.5" />
                MCP tools/list
              </button>
              <button
                type="button"
                disabled={running !== null}
                onClick={() =>
                  runAction("stock", () =>
                    autonomoApi.callMcpRpc("tools/call", {
                      name: "check_realtime_stock",
                      arguments: { skuOrId: "CAF-BRA-250" },
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                Consultar stock real (CAF-BRA-250)
              </button>
              <button
                type="button"
                disabled={running !== null}
                onClick={() =>
                  runAction(
                    "order",
                    () =>
                      autonomoApi.callMcpRpc("tools/call", {
                        name: "create_agent_order",
                        arguments: {
                          idempotencyKey: `mcp-demo-${Date.now()}`,
                          customerName: "Agente Comprador Gemini",
                          paymentMethod: "ap2_mandate",
                          items: [{ skuOrId: "CAF-BRA-250", qty: 1 }],
                        },
                      }),
                    true
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Simular Compra desde IA Externa
              </button>
            </div>

            <pre className="mt-4 max-h-72 overflow-auto rounded-2xl bg-[#111210] p-4 font-mono text-[11px] leading-relaxed text-emerald-200">
              {mcpOutput}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
