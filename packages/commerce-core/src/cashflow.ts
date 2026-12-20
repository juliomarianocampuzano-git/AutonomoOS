import type { CashflowMovement } from "./types.js";

export interface DailyCashProjection {
  date: string; // YYYY-MM-DD
  projectedInflowCents: number;
  scheduledInflowCents: number;
  scheduledOutflowCents: number;
  netDeltaCents: number;
  endingBalanceCents: number;
  belowSafetyBuffer: boolean;
  events: Array<{
    id: string;
    description: string;
    type: "inflow" | "outflow";
    amountCents: number;
  }>;
}

export interface CashflowForecast {
  startingBalanceCents: number;
  safetyBufferCents: number;
  projectedEndBalance30dCents: number;
  lowestBalanceCents: number;
  lowestBalanceDate: string;
  totalScheduledOutflows30dCents: number;
  totalExpectedInflows30dCents: number;
  crunchDetected: boolean;
  crunchDate?: string;
  runwayDays: number;
  days: DailyCashProjection[];
  alerts: string[];
}

function formatYmd(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export function projectCashflow30Days(params: {
  startingBalanceCents: number;
  movements: CashflowMovement[];
  avgDailySalesCents: number;
  safetyBufferCents: number;
  startDate?: Date;
  horizonDays?: number;
}): CashflowForecast {
  const {
    startingBalanceCents,
    movements,
    avgDailySalesCents,
    safetyBufferCents,
    startDate = new Date(),
    horizonDays = 30,
  } = params;

  const scheduled = movements.filter((m) => m.status === "scheduled");
  const byDate = new Map<string, CashflowMovement[]>();
  for (const m of scheduled) {
    const list = byDate.get(m.dueDate) ?? [];
    list.push(m);
    byDate.set(m.dueDate, list);
  }

  let runningBalance = startingBalanceCents;
  let lowestBalanceCents = startingBalanceCents;
  let lowestBalanceDate = formatYmd(startDate);
  let totalScheduledOutflows30dCents = 0;
  let totalExpectedInflows30dCents = 0;
  let crunchDate: string | undefined;
  let runwayDays = horizonDays;
  let negativeReached = false;

  const days: DailyCashProjection[] = [];

  for (let offset = 0; offset < horizonDays; offset++) {
    const current = addDays(startDate, offset);
    const ymd = formatYmd(current);
    const dayEvents = byDate.get(ymd) ?? [];

    // Conservative weekend/weekday smoothing: 85% baseline daily organic sales
    const projectedInflowCents = Math.round(avgDailySalesCents * 0.85);
    const scheduledInflowCents = dayEvents
      .filter((e) => e.type === "inflow")
      .reduce((acc, e) => acc + e.amountCents, 0);
    const scheduledOutflowCents = dayEvents
      .filter((e) => e.type === "outflow")
      .reduce((acc, e) => acc + e.amountCents, 0);

    const netDeltaCents = projectedInflowCents + scheduledInflowCents - scheduledOutflowCents;
    runningBalance += netDeltaCents;

    totalExpectedInflows30dCents += projectedInflowCents + scheduledInflowCents;
    totalScheduledOutflows30dCents += scheduledOutflowCents;

    if (runningBalance < lowestBalanceCents) {
      lowestBalanceCents = runningBalance;
      lowestBalanceDate = ymd;
    }

    const belowSafetyBuffer = runningBalance < safetyBufferCents;
    if (belowSafetyBuffer && !crunchDate) {
      crunchDate = ymd;
    }
    if (runningBalance < 0 && !negativeReached) {
      negativeReached = true;
      runwayDays = offset;
    }

    days.push({
      date: ymd,
      projectedInflowCents,
      scheduledInflowCents,
      scheduledOutflowCents,
      netDeltaCents,
      endingBalanceCents: runningBalance,
      belowSafetyBuffer,
      events: dayEvents.map((e) => ({
        id: e.id,
        description: e.description,
        type: e.type,
        amountCents: e.amountCents,
      })),
    });
  }

  const alerts: string[] = [];
  if (negativeReached) {
    alerts.push(
      `Riesgo crítico de caja negativa el ${lowestBalanceDate} (saldo mínimo proyectado: $${(lowestBalanceCents / 100).toFixed(2)}).`
    );
  } else if (crunchDate) {
    alerts.push(
      `Tu caja caerá debajo del colchón de seguridad ($${(safetyBufferCents / 100).toFixed(2)}) el ${crunchDate}. Conviene acelerar cobros o liquidar stock inmovilizado antes de esa fecha.`
    );
  }

  const biggestOutflow = scheduled
    .filter((m) => m.type === "outflow")
    .sort((a, b) => b.amountCents - a.amountCents)[0];
  if (biggestOutflow) {
    alerts.push(
      `Mayor vencimiento próximo: ${biggestOutflow.description} ($${(biggestOutflow.amountCents / 100).toFixed(2)}) el ${biggestOutflow.dueDate}.`
    );
  }

  return {
    startingBalanceCents,
    safetyBufferCents,
    projectedEndBalance30dCents: runningBalance,
    lowestBalanceCents,
    lowestBalanceDate,
    totalScheduledOutflows30dCents,
    totalExpectedInflows30dCents,
    crunchDetected: Boolean(crunchDate),
    crunchDate,
    runwayDays,
    days,
    alerts,
  };
}
