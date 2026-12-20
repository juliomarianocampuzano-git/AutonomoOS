import { useState } from "react";
import type { CashflowForecast, CashflowMovement, PurchaseOrder } from "@autonomo/commerce-core";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  FileSpreadsheet,
  Sparkles,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtMoney, fmtShortDate } from "../lib/format";

interface CashflowViewProps {
  balanceCents: number;
  forecast: CashflowForecast;
  movements: CashflowMovement[];
  purchaseOrders: PurchaseOrder[];
  onScanInvoice: (params: {
    rawText: string;
    imageBase64?: string;
    mimeType?: string;
  }) => Promise<{
    autonomyLevel: "auto_executed" | "pending_approval";
    extracted: { vendor: string; amountCents: number; dueDate: string; confidence: number };
  }>;
}

export function CashflowView({
  balanceCents,
  forecast,
  movements,
  purchaseOrders,
  onScanInvoice,
}: CashflowViewProps) {
  const [invoiceText, setInvoiceText] = useState("");
  const [imageBase64, setImageBase64] = useState<string | undefined>();
  const [mimeType, setMimeType] = useState<string | undefined>();
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);

  const chartData = forecast.days.map((d) => ({
    date: fmtShortDate(d.date),
    fullDate: d.date,
    saldo: Number((d.endingBalanceCents / 100).toFixed(2)),
    vencimientos: d.events.map((e) => `${e.description} (${fmtMoney(e.amountCents)})`).join(" · "),
  }));
  const safetyDollars = Number((forecast.safetyBufferCents / 100).toFixed(2));

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMimeType(file.type || "image/jpeg");
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      setImageBase64(base64);
      if (!invoiceText.trim()) {
        setInvoiceText(`Foto de boleta adjunta: ${file.name}`);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleScan(e: React.FormEvent) {
    e.preventDefault();
    if ((!invoiceText.trim() && !imageBase64) || scanning) return;
    setScanning(true);
    setScanResult(null);
    try {
      const res = await onScanInvoice({
        rawText: invoiceText.trim(),
        imageBase64,
        mimeType,
      });
      setScanResult(
        res.autonomyLevel === "auto_executed"
          ? `¡Listo! Boleta de ${res.extracted.vendor} por ${fmtMoney(res.extracted.amountCents)} agendada para el ${fmtShortDate(res.extracted.dueDate)}.`
          : `La lectura no quedó 100% clara (${Math.round(res.extracted.confidence * 100)}%). La dejamos en 'Por Aprobar' para que confirmes el monto antes de sumarla.`
      );
      setInvoiceText("");
      setImageBase64(undefined);
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Plain-Spanish Liquidity Alert */}
      {forecast.crunchDetected && (
        <div className="flex flex-col gap-3 rounded-3xl border border-rose-500/35 bg-rose-500/10 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Aviso anticipado: el {fmtShortDate(forecast.crunchDate ?? forecast.lowestBalanceDate)} tu caja baja del mínimo de seguridad
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Al juntarse el alquiler y facturas de proveedores, tu saldo bajaría a{" "}
                <strong className="font-mono text-rose-700">
                  {fmtMoney(forecast.lowestBalanceCents)}
                </strong>{" "}
                (tu mínimo recomendado es {fmtMoney(forecast.safetyBufferCents)}). Puedes activar el
                combo de liquidación en <strong>Por Aprobar</strong> para sumar caja antes de esa
                fecha.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Clean 4-Metric Financial Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="luxury-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">Dinero disponible hoy</div>
          <div className="mt-2 font-mono text-lg font-extrabold tabular-nums text-[var(--text-primary)] sm:text-2xl">
            {fmtMoney(balanceCents)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">Efectivo + banco + QR</div>
        </div>

        <div className="luxury-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">Punto más bajo del mes</div>
          <div
            className={`mt-2 font-mono text-lg font-extrabold tabular-nums sm:text-2xl ${
              forecast.lowestBalanceCents < forecast.safetyBufferCents
                ? "text-rose-600"
                : "text-emerald-700"
            }`}
          >
            {fmtMoney(forecast.lowestBalanceCents)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
            Estimado el {fmtShortDate(forecast.lowestBalanceDate)}
          </div>
        </div>

        <div className="luxury-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">Pagos que vencen en 30d</div>
          <div className="mt-2 font-mono text-lg font-extrabold tabular-nums text-rose-600 sm:text-2xl">
            -{fmtMoney(forecast.totalScheduledOutflows30dCents)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">Alquiler, nómina y compras</div>
        </div>

        <div className="luxury-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[var(--text-muted)]">Saldo esperado fin de mes</div>
          <div className="mt-2 font-mono text-lg font-extrabold tabular-nums text-emerald-700 sm:text-2xl">
            {fmtMoney(forecast.projectedEndBalance30dCents)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-muted)]">Con ritmo de ventas actual</div>
        </div>
      </div>

      {/* Main Split: Interactive Recharts 30-Day Area Chart + Easy Bill Scanner */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="luxury-card rounded-3xl p-5 sm:p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
                <Wallet className="h-4 w-4 text-emerald-600" />
                Proyección de tu dinero (próximos 30 días)
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Pasa el cursor o toca la curva para ver cuánto dinero tendrás cada día
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Saldo proyectado
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-600">
                <span className="h-0.5 w-4 bg-rose-500" /> Colchón seguro
              </span>
            </div>
          </div>

          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 12, right: 12, left: -6, bottom: 0 }}>
                <defs>
                  <linearGradient id="cashflow30Grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(138,140,133,0.16)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: "#8a8c85" }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={22}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#8a8c85" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]!.payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-2xl border border-white/15 bg-[#111210] px-4 py-3 text-xs text-white shadow-xl">
                        <div className="font-bold text-emerald-300">{row.date}</div>
                        <div className="mt-1 font-mono text-base font-extrabold">
                          ${row.saldo.toLocaleString("es-AR")}
                        </div>
                        {row.vencimientos ? (
                          <div className="mt-1 max-w-xs text-[11px] text-amber-200">
                            {row.vencimientos}
                          </div>
                        ) : (
                          <div className="mt-1 text-[11px] text-neutral-400">
                            Sin vencimientos grandes este día
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  y={safetyDollars}
                  stroke="#e11d48"
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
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
                  fill="url(#cashflow30Grad)"
                  activeDot={{ r: 6, fill: "#10b981", stroke: "#fff", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Bill & Receipt Scanner */}
        <section className="luxury-card rounded-3xl p-5 sm:p-6 lg:col-span-4">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-[11px] font-bold text-emerald-700">
            <Sparkles className="h-3.5 w-3.5" />
            Lector automático de facturas
          </div>
          <h3 className="mt-2.5 text-base font-bold text-[var(--text-primary)]">
            Sube una boleta o factura de proveedor
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Saca una foto o pega los datos: el contador digital lee el monto y la fecha de
            vencimiento para actualizar tu proyección al instante.
          </p>

          <form onSubmit={handleScan} className="mt-4 space-y-3">
            <textarea
              rows={3}
              value={invoiceText}
              onChange={(e) => setInvoiceText(e.target.value)}
              placeholder="Ej: Factura #C-8821 Proveedor: Origen Vegetal Total: $240 vencimiento 2026-12-27"
              className="w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-emerald-600 focus:bg-[var(--bg-surface)]"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setInvoiceText(
                    "Factura #C-8821 Proveedor: Distribuidora Origen Vegetal Total: $240.00 vencimiento 2026-12-27"
                  )
                }
                className="rounded-xl bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Probar factura clara
              </button>
              <button
                type="button"
                onClick={() => setInvoiceText("Recibo borroso sin monto claro reparacion cafetera")}
                className="rounded-xl bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Probar boleta borrosa
              </button>
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] py-2.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-emerald-600 hover:text-[var(--text-primary)]">
              <Camera className="h-4 w-4" />
              <span>{imageBase64 ? "Foto cargada y lista" : "Adjuntar foto de la factura"}</span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>

            <button
              type="submit"
              disabled={scanning || (!invoiceText.trim() && !imageBase64)}
              className="luxury-btn-primary w-full rounded-2xl py-3 text-xs font-extrabold transition disabled:opacity-50"
            >
              {scanning ? "Leyendo factura..." : "Registrar factura"}
            </button>
          </form>

          {scanResult && (
            <div className="mt-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700">
              {scanResult}
            </div>
          )}
        </section>
      </div>

      {/* Movements & Supplier Orders */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="luxury-card rounded-3xl p-5 sm:p-6 lg:col-span-7">
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            Entradas, salidas y próximos vencimientos ({movements.length})
          </h3>
          <div className="mt-3 divide-y divide-[var(--border-hairline)]">
            {movements.slice(0, 10).map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      m.type === "inflow"
                        ? "bg-emerald-500/15 text-emerald-700"
                        : "bg-rose-500/15 text-rose-700"
                    }`}
                  >
                    {m.type === "inflow" ? (
                      <ArrowDownLeft className="h-4 w-4" />
                    ) : (
                      <ArrowUpRight className="h-4 w-4" />
                    )}
                  </span>
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">{m.description}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {m.category} · {fmtShortDate(m.dueDate)} ·{" "}
                      {m.status === "scheduled" ? "Programado" : "Cobrado / Pagado"}
                    </div>
                  </div>
                </div>
                <div
                  className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
                    m.type === "inflow" ? "text-emerald-700" : "text-rose-600"
                  }`}
                >
                  {m.type === "inflow" ? "+" : "-"}
                  {fmtMoney(m.amountCents)}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="luxury-card rounded-3xl p-5 sm:p-6 lg:col-span-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Pedidos a proveedores ({purchaseOrders.length})
          </h3>
          <div className="mt-3.5 space-y-3">
            {purchaseOrders.map((po) => (
              <div
                key={po.id}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-primary)]">{po.supplierName}</span>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                    {po.status === "received" ? "Recibido" : "Aprobado"}
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Llegada estimada: {fmtShortDate(po.expectedAt)}</span>
                  <strong className="font-mono text-xs text-[var(--text-primary)]">
                    {fmtMoney(po.totalCostCents)}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
