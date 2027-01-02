import {
  contractCappedRate,
  deterministicRiskReasons,
  exceedsContractCap,
  grossProfit,
  marginBp,
  percentToBasisPoints,
  profitCurve,
  projectedTrips,
  rateChangeBp,
} from "@/lib/calc";
import { formatRupiah, parseRupiahInput } from "@/lib/format";
import { DecideBodySchema, type DecisionAction, type OptionCode, type RouteCostSnapshot } from "@/lib/schemas";
import type { RouteRow, StagingItem } from "./data";

/** Batas Adjust 115% dari tarif lama (PRD 9.5), ditulis sebagai kenaikan 15%. */
const MAX_ADJUST_BP = 1500;

/** Tarif dan trip diambil dari staging, supaya pratinjau cocok dengan saat usulan dibuat. */
export function toSnapshot(staging: StagingItem, route: RouteRow): RouteCostSnapshot {
  return {
    route_id: staging.route_id,
    current_freight_rate: staging.old_rate,
    min_margin_bp: percentToBasisPoints(route.min_margin_pct),
    max_rate_increase_bp: percentToBasisPoints(route.max_rate_increase_pct),
    price_elasticity: route.price_elasticity,
    monthly_trips_baseline: staging.baseline_monthly_trips,
    costs: route.costs,
  };
}

const optionRate = (staging: StagingItem, option: OptionCode) =>
  staging.evaluated_options.find((o) => o.option === option)!.rate;

export function stagingCurve(staging: StagingItem, snapshot: RouteCostSnapshot) {
  return profitCurve(snapshot, staging.projected_cost_per_trip, {
    full_recovery: optionRate(staging, "FULL_RECOVERY"),
    contract_capped: optionRate(staging, "CONTRACT_CAPPED"),
    hold_current: optionRate(staging, "HOLD_CURRENT"),
  });
}

/** Metrik untuk satu tarif Adjust. Semua angka dari lib/calc, sama dengan server. */
export function previewAdjust(staging: StagingItem, snapshot: RouteCostSnapshot, rate: number) {
  const cost = staging.projected_cost_per_trip;
  const trips = projectedTrips(snapshot, rate);
  const profit = grossProfit(rate, cost, trips);
  return {
    rate_change_bp: rateChangeBp(rate, staging.old_rate),
    margin_bp: marginBp(rate, cost),
    projected_trips: trips,
    monthly_gross_profit: profit,
    risk_reasons: deterministicRiskReasons({
      rate,
      old_rate: staging.old_rate,
      cap_bp: snapshot.max_rate_increase_bp,
      min_margin_bp: snapshot.min_margin_bp,
      cost_per_trip: cost,
      monthly_gross_profit: profit,
      stressed_monthly_gross_profit: staging.stressed_monthly_gross_profit,
    }),
  };
}

export type DecisionDraft = { action: DecisionAction; rate: string; maker: string; notes: string };
export type DecisionErrors = { rate?: string; maker?: string; notes?: string };

const { adjusted_rate, decision_maker, decision_notes } = DecideBodySchema.shape;

/** Pesan error dari skema bersama, dengan nama field diganti label yang dilihat pengguna. */
export function makerError(maker: string): string | undefined {
  const result = decision_maker.safeParse(maker.trim());
  return result.success ? undefined : result.error.issues[0].message.replace("decision_maker", "Nama penyetuju");
}

function notesError(staging: StagingItem, { action, notes }: DecisionDraft): string | undefined {
  const required = staging.risk_level === "HIGH_RISK" || action !== "APPROVED";
  if (!required && notes.trim() === "") return undefined;
  const result = decision_notes.safeParse(notes.trim());
  return result.success ? undefined : result.error.issues[0].message.replace("decision_notes", "Catatan wajib diisi,");
}

function rateError(staging: StagingItem, input: string): string | undefined {
  const rate = parseRupiahInput(input);
  if (rate === null) return "Isi tarif dalam Rupiah bulat, misalnya 4.770.000.";
  if (!adjusted_rate.safeParse(rate).success) return "Tarif harus kelipatan Rp1.000.";
  if (rate <= staging.projected_cost_per_trip) {
    return `Tarif harus di atas biaya per trip ${formatRupiah(staging.projected_cost_per_trip)}.`;
  }
  if (exceedsContractCap(rate, staging.old_rate, MAX_ADJUST_BP)) {
    return `Tarif maksimal ${formatRupiah(contractCappedRate(staging.old_rate, MAX_ADJUST_BP))}, yaitu 115% dari tarif lama.`;
  }
  return undefined;
}

/** Aturan PRD 9.5 untuk umpan balik cepat. Server tetap memeriksa ulang semuanya. */
export function decisionErrors(staging: StagingItem, draft: DecisionDraft): DecisionErrors {
  return {
    rate: draft.action === "ADJUSTED" ? rateError(staging, draft.rate) : undefined,
    maker: makerError(draft.maker),
    notes: notesError(staging, draft),
  };
}
