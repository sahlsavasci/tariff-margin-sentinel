/**
 * Template rasional server (PRD 7.4): memuat semua angka, tanpa catatan agen.
 * `agent_note` disimpan terpisah di `rate_staging.agent_note`.
 *
 * Semua pemformatan angka memakai `lib/format.ts` (id-ID) supaya tidak ada
 * format ad-hoc di modul lain; tidak ada rumus bisnis di sini.
 */

import { formatBp, formatRupiah, formatSignedBp, formatTrips } from '../format';
import type { OptionCode, RouteEvaluation, RouteOption } from '../schemas';

export interface RationaleFormatter {
  rupiah(amount: number): string;
  /** Basis poin → `23,44%` (tanpa tanda). */
  percentFromBp(bp: number): string;
  /** Basis poin → `+5,00%`, `-1,50%`, `0,00%`. */
  signedPercentFromBp(bp: number): string;
  /** Trip → `38,4` (satu desimal, id-ID). */
  trips(value: number): string;
}

export const defaultRationaleFormatter: RationaleFormatter = {
  rupiah: formatRupiah,
  percentFromBp: formatBp,
  signedPercentFromBp: formatSignedBp,
  trips: formatTrips,
};

export interface RationaleInput {
  evaluation: RouteEvaluation;
  selectedOption: OptionCode;
  oldRate: number;
  minMarginBp: number;
  maxRateIncreaseBp: number;
  formatter?: RationaleFormatter;
}

function findOption(evaluation: RouteEvaluation, option: OptionCode): RouteOption {
  const found = evaluation.options.find((candidate) => candidate.option === option);
  if (!found) {
    throw new Error(`Opsi ${option} tidak ditemukan pada evaluasi ${evaluation.route_id}.`);
  }
  return found;
}

/** Template server untuk satu baris staging. */
export function buildRationaleTemplate(input: RationaleInput): string {
  const fmt = input.formatter ?? defaultRationaleFormatter;
  const { evaluation, selectedOption, minMarginBp, maxRateIncreaseBp } = input;
  const selected = findOption(evaluation, selectedOption);
  const defaultOption = findOption(evaluation, evaluation.default_option);
  const target = fmt.percentFromBp(minMarginBp);

  if (selected.option !== defaultOption.option) {
    const rateSentence =
      selected.rate === input.oldRate
        ? `Tarif tetap ${fmt.rupiah(selected.rate)}.`
        : `Tarif menjadi ${fmt.rupiah(selected.rate)} (${fmt.signedPercentFromBp(selected.rate_change_bp)}).`;
    const diff = selected.monthly_gross_profit - defaultOption.monthly_gross_profit;
    return (
      `Agen memilih ${selected.option} menggantikan default ${defaultOption.option}. ` +
      `${rateSentence} ` +
      `Margin ${fmt.percentFromBp(selected.margin_bp)} (target ${target}). ` +
      `Laba kotor ${fmt.rupiah(selected.monthly_gross_profit)}/bulan, ` +
      `dibanding ${fmt.rupiah(defaultOption.monthly_gross_profit)}/bulan pada ${defaultOption.option} ` +
      `(selisih ${fmt.rupiah(Math.abs(diff))}/bulan).`
    );
  }

  const base =
    `Rekomendasi ${selected.option}: tarif ${fmt.rupiah(selected.rate)} ` +
    `(${fmt.signedPercentFromBp(selected.rate_change_bp)}). ` +
    `Margin ${fmt.percentFromBp(selected.margin_bp)} (target ${target}). ` +
    `Proyeksi ${fmt.trips(selected.projected_trips)} trip/bulan, ` +
    `laba kotor ${fmt.rupiah(selected.monthly_gross_profit)}/bulan, ` +
    `dibanding ${fmt.rupiah(evaluation.stressed_monthly_gross_profit)} bila tarif ditahan.`;

  // Opsi yang melewati batas kontrak (biasanya FULL_RECOVERY) dijelaskan
  // sebagai pembanding, sesuai contoh PRD 7.4 untuk RT-01.
  const overCap = evaluation.options.find(
    (option) =>
      option.option !== selected.option && option.risk_reasons.includes('EXCEEDS_CONTRACT_CAP'),
  );
  if (overCap) {
    return (
      `${base} ${overCap.option} (${fmt.rupiah(overCap.rate)}, ` +
      `${fmt.signedPercentFromBp(overCap.rate_change_bp)}) melewati batas kontrak ` +
      `${fmt.percentFromBp(maxRateIncreaseBp)} dan menurunkan laba menjadi ` +
      `${fmt.rupiah(overCap.monthly_gross_profit)}/bulan.`
    );
  }

  const hold = findOption(evaluation, 'HOLD_CURRENT');
  if (hold.option !== selected.option) {
    return (
      `${base} HOLD_CURRENT (${fmt.rupiah(hold.rate)}) menghasilkan margin ` +
      `${fmt.percentFromBp(hold.margin_bp)} dan laba ${fmt.rupiah(hold.monthly_gross_profit)}/bulan.`
    );
  }
  return base;
}
