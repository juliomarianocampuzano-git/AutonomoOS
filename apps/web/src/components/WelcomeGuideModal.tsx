import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  MessageSquare,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import type { NavTab } from "./CommandPalette";

interface WelcomeGuideModalProps {
  open: boolean;
  onClose: () => void;
  onJump: (tab: NavTab) => void;
}

const STEPS = [
  {
    num: "01",
    title: "Cobra en 3 segundos (incluso sin internet)",
    description:
      "Usa 'Cobrar (Caja)' desde cualquier celular o tablet. Si se corta el Wi-Fi del local, las ventas se guardan seguras en tu equipo y se sincronizan solas al volver la señal.",
    tab: "pos" as NavTab,
    cta: "Probar Caja Rápida",
    icon: ShoppingBag,
    tone: "bg-emerald-500/12 text-emerald-700",
  },
  {
    num: "02",
    title: "WhatsApp atendido 24/7 sin sonar como robot",
    description:
      "Tu asistente responde precios, stock real y horarios al instante. Si un cliente tiene un reclamo o pide devolución, se frena y te avisa para que respondas vos.",
    tab: "inbox" as NavTab,
    cta: "Ver Chats de WhatsApp",
    icon: MessageSquare,
    tone: "bg-sky-500/12 text-sky-700",
  },
  {
    num: "03",
    title: "Te avisa antes de quedarte sin mercadería o sin dinero",
    description:
      "Calcula para cuántos días te alcanza cada producto y proyecta tu saldo los próximos 30 días avisándote con tiempo si viene un vencimiento fuerte como alquiler o proveedores.",
    tab: "cashflow" as NavTab,
    cta: "Ver Mi Dinero",
    icon: Wallet,
    tone: "bg-amber-500/12 text-amber-700",
  },
  {
    num: "04",
    title: "Vos siempre tenés la última palabra en 1 clic",
    description:
      "El sistema prepara órdenes de compra, combos para liquidar mercadería parada y avisos a clientes VIP, pero nunca gasta dinero ni cambia precios grandes sin que aprietes 'Aprobar'.",
    tab: "approvals" as NavTab,
    cta: "Ver Decisiones Pendientes",
    icon: ShieldCheck,
    tone: "bg-violet-500/12 text-violet-700",
  },
];

export function WelcomeGuideModal({ open, onClose, onJump }: WelcomeGuideModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="luxury-card max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-3xl p-6 sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Guía rápida · Sin complicaciones técnicas
                </div>
                <h2 className="font-editorial mt-3 text-3xl tracking-tight text-[var(--text-primary)] sm:text-4xl">
                  ¿Qué es AutonomoOS y cómo maneja tu negocio?
                </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
                  Imagina tener un <strong>gerente digital disponible las 24 horas</strong> que cobra
                  en mostrador, contesta WhatsApp, revisa el stock y cuida tu plata. Ahora estás
                  viendo un comercio de ejemplo (<em>Casa Brava</em>) listo para que toques todo sin
                  miedo.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-2 text-[var(--text-muted)] transition hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.num}
                    className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${step.tone}`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="font-mono text-xs font-bold text-[var(--text-muted)]">
                          PASO {step.num}
                        </span>
                      </div>
                      <h3 className="mt-3 text-sm font-bold text-[var(--text-primary)]">
                        {step.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {step.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onJump(step.tab);
                        onClose();
                      }}
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                    >
                      {step.cta}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-5">
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>Puedes volver a abrir esta guía en cualquier momento desde arriba.</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="luxury-btn-primary rounded-xl px-5 py-2.5 text-xs font-bold transition"
              >
                ¡Entendido, empezar a explorar!
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
