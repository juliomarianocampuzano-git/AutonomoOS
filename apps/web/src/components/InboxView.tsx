import { useMemo, useState } from "react";
import type { Contact, Conversation } from "@autonomo/commerce-core";
import {
  Bot,
  CheckCheck,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
  UserCheck,
  UserCircle2,
} from "lucide-react";
import { fmtMoney, fmtShortTime } from "../lib/format";
import { getInitials } from "./ProductArtwork";

interface InboxViewProps {
  conversations: Conversation[];
  contacts: Contact[];
  onSendMessage: (
    conversationId: string,
    payload: { sender: "customer" | "human"; content: string; mediaType?: "text" | "audio" }
  ) => Promise<void>;
  onSetHandoff: (conversationId: string, mode: "ai" | "human") => Promise<void>;
  onResolve: (conversationId: string) => Promise<void>;
}

function humanPipeline(stage: Contact["pipelineStage"]): { label: string; style: string } {
  switch (stage) {
    case "vip":
      return { label: "Cliente VIP", style: "bg-amber-500/15 text-amber-800" };
    case "at_risk":
      return { label: "Atención prioritaria", style: "bg-rose-500/15 text-rose-700" };
    case "customer":
      return { label: "Cliente habitual", style: "bg-emerald-500/15 text-emerald-700" };
    default:
      return { label: "Nuevo interesado", style: "bg-sky-500/15 text-sky-700" };
  }
}

export function InboxView({
  conversations,
  contacts,
  onSendMessage,
  onSetHandoff,
  onResolve,
}: InboxViewProps) {
  const [filter, setFilter] = useState<"all" | "human" | "ai">("all");
  const [selectedId, setSelectedId] = useState<string>(() => conversations[0]?.id ?? "");
  const [replyText, setReplyText] = useState("");
  const [simCustomerText, setSimCustomerText] = useState("");
  const [sending, setSending] = useState(false);

  const filtered = useMemo(() => {
    return conversations.filter((c) => {
      if (filter === "human") return c.assigneeMode === "human" && c.status !== "resolved";
      if (filter === "ai") return c.assigneeMode === "ai";
      return true;
    });
  }, [conversations, filter]);

  const activeConv =
    conversations.find((c) => c.id === selectedId) ?? filtered[0] ?? conversations[0];
  const activeContact = contacts.find((ct) => ct.id === activeConv?.contactId);

  async function handleHumanReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConv || !replyText.trim() || sending) return;
    setSending(true);
    try {
      await onSendMessage(activeConv.id, { sender: "human", content: replyText.trim() });
      setReplyText("");
    } finally {
      setSending(false);
    }
  }

  async function handleSimulateCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConv || !simCustomerText.trim() || sending) return;
    setSending(true);
    try {
      await onSendMessage(activeConv.id, {
        sender: "customer",
        content: simCustomerText.trim(),
        mediaType: "text",
      });
      setSimCustomerText("");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left: Conversations List */}
      <aside className="luxury-card rounded-3xl p-4 lg:col-span-4">
        <div className="flex items-center justify-between pb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            Mensajes de clientes
          </h3>
          <span className="text-[11px] font-medium text-[var(--text-muted)]">WhatsApp · IG</span>
        </div>

        <div className="mb-3 flex gap-1.5">
          {(
            [
              { id: "all", label: `Todos (${conversations.length})` },
              {
                id: "human",
                label: `Te necesitan (${conversations.filter((c) => c.assigneeMode === "human" && c.status !== "resolved").length})`,
              },
              {
                id: "ai",
                label: `Automático (${conversations.filter((c) => c.assigneeMode === "ai").length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`flex-1 rounded-xl py-1.5 text-[11px] font-bold transition ${
                filter === f.id
                  ? "bg-[#121311] text-white"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          {filtered.map((conv) => {
            const isSelected = conv.id === activeConv?.id;
            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => setSelectedId(conv.id)}
                className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition ${
                  isSelected
                    ? "border-[var(--border-strong)] bg-[var(--bg-elevated)]"
                    : "border-transparent hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                    conv.assigneeMode === "human" && conv.status !== "resolved"
                      ? "bg-rose-500/15 text-rose-700"
                      : "bg-emerald-500/15 text-emerald-700"
                  }`}
                >
                  {getInitials(conv.customerName)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                      {conv.customerName}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        conv.status === "resolved"
                          ? "bg-stone-500/15 text-[var(--text-muted)]"
                          : conv.assigneeMode === "human"
                            ? "bg-rose-500/15 text-rose-700"
                            : "bg-emerald-500/15 text-emerald-700"
                      }`}
                    >
                      {conv.status === "resolved"
                        ? "Resuelto"
                        : conv.assigneeMode === "human"
                          ? "Tu turno"
                          : "Automático"}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                    {conv.lastMessagePreview}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                    <span className="uppercase">{conv.channel}</span>
                    <span>{fmtShortTime(conv.updatedAt)}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Center: Sleek Conversation Thread */}
      <section className="luxury-card flex flex-col overflow-hidden rounded-3xl lg:col-span-5">
        {!activeConv ? (
          <div className="p-12 text-center text-xs text-[var(--text-muted)]">
            Elige un chat de la izquierda para verlo.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#121311] text-xs font-bold text-white">
                  {getInitials(activeConv.customerName)}
                </span>
                <div>
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">
                    {activeConv.customerName}
                  </h4>
                  <div className="font-mono text-[11px] text-[var(--text-muted)]">
                    {activeConv.customerPhone}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeConv.assigneeMode === "ai" ? (
                  <button
                    type="button"
                    onClick={() => onSetHandoff(activeConv.id, "human")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-rose-700"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Responder yo
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSetHandoff(activeConv.id, "ai")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-emerald-700"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Activar automático
                  </button>
                )}
                {activeConv.status !== "resolved" && (
                  <button
                    type="button"
                    onClick={() => onResolve(activeConv.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Listo
                  </button>
                )}
              </div>
            </div>

            {activeConv.handoffReason && (
              <div className="border-b border-rose-500/20 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-700">
                Motivo del aviso: {activeConv.handoffReason}
              </div>
            )}

            {/* Chat Bubbles */}
            <div
              className="flex-1 space-y-3 overflow-y-auto bg-[var(--bg-elevated)] p-4"
              style={{ maxHeight: 370 }}
            >
              {activeConv.messages.map((m) => {
                const isCustomer = m.sender === "customer";
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isCustomer ? "items-start" : "items-end"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-2xs ${
                        isCustomer
                          ? "rounded-tl-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          : m.sender === "ai"
                            ? "rounded-tr-sm bg-[#121311] text-white"
                            : "rounded-tr-sm bg-emerald-600 text-white"
                      }`}
                    >
                      {m.mediaType === "audio" && (
                        <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <Mic className="h-3 w-3" /> Audio entendido automáticamente
                        </div>
                      )}
                      <div>{m.transcript ?? m.content}</div>
                    </div>
                    <span className="mt-1 text-[10px] text-[var(--text-muted)]">
                      {isCustomer
                        ? activeConv.customerName.split(" ")[0]
                        : m.sender === "ai"
                          ? "Asistente automático"
                          : "Tú"}{" "}
                      · {fmtShortTime(m.createdAt)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Reply + Built-in Demo Tester */}
            <div className="space-y-3 border-t border-[var(--border-hairline)] p-4">
              <form onSubmit={handleHumanReply} className="flex gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Escribe una respuesta directa al WhatsApp del cliente..."
                  className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Enviar
                </button>
              </form>

              <form
                onSubmit={handleSimulateCustomer}
                className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    Probar cómo responde tu asistente
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSimCustomerText("¿Tienen stock de Café Brasil Santos 250g?")}
                      className="rounded-lg bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-bold text-emerald-700 shadow-2xs"
                    >
                      Preguntar stock
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSimCustomerText("Mi pedido vino roto y quiero un reembolso ya")
                      }
                      className="rounded-lg bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-bold text-rose-700 shadow-2xs"
                    >
                      Probar reclamo
                    </button>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={simCustomerText}
                    onChange={(e) => setSimCustomerText(e.target.value)}
                    placeholder="Simula un mensaje del cliente..."
                    className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !simCustomerText.trim()}
                    className="rounded-xl bg-[#121311] px-3.5 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Probar
                  </button>
                </div>
              </form>
            </div>
          </>
        )}
      </section>

      {/* Right: Customer Card */}
      <aside className="luxury-card rounded-3xl p-5 lg:col-span-3">
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] pb-3">
          <UserCircle2 className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">Perfil del cliente</h3>
        </div>
        {!activeContact ? (
          <p className="mt-4 text-xs text-[var(--text-muted)]">Sin ficha vinculada.</p>
        ) : (
          <div className="mt-4 space-y-4 text-xs">
            <div>
              <div className="text-base font-bold text-[var(--text-primary)]">
                {activeContact.name}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                {activeContact.phone}
              </div>
              {activeContact.email && (
                <div className="text-[11px] text-[var(--text-muted)]">{activeContact.email}</div>
              )}
              <span
                className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  humanPipeline(activeContact.pipelineStage).style
                }`}
              >
                {humanPipeline(activeContact.pipelineStage).label}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Total comprado</div>
                <div className="mt-1 font-mono text-sm font-extrabold text-emerald-700">
                  {fmtMoney(activeContact.lifetimeValueCents)}
                </div>
              </div>
              <div className="rounded-2xl bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Compras</div>
                <div className="mt-1 font-mono text-sm font-extrabold text-[var(--text-primary)]">
                  {activeContact.ordersCount}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Intereses
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {activeContact.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                Notas útiles para venderle mejor
              </div>
              <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">
                {activeContact.notes}
              </p>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
