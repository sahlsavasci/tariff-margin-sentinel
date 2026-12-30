import type { OptionCode, RiskReasonCode } from "@/lib/schemas";

/** Huruf A/B/H mengikuti PRD 7.2 dan dipakai sebagai penanda titik di kurva. */
export const OPTION_LABELS: Record<OptionCode, { letter: string; label: string }> = {
  FULL_RECOVERY: { letter: "A", label: "Pulihkan margin penuh" },
  CONTRACT_CAPPED: { letter: "B", label: "Naik sampai batas kontrak" },
  HOLD_CURRENT: { letter: "H", label: "Tahan tarif" },
};

export const RISK_LABELS: Record<RiskReasonCode, string> = {
  EXCEEDS_CONTRACT_CAP: "Melewati batas kontrak",
  RATE_CHANGE_EXCEEDS_5_PCT: "Tarif berubah lebih dari 5%",
  BELOW_MIN_MARGIN_TARGET: "Margin di bawah target minimum",
  PROFIT_WORSE_THAN_NO_ACTION: "Laba lebih rendah daripada menahan tarif",
  AGENT_OVERRIDE_DEFAULT: "Agen mengganti pilihan default",
};

export function RiskList({ reasons }: { reasons: RiskReasonCode[] }) {
  if (reasons.length === 0) return "Tidak ada";
  return (
    <ul>
      {reasons.map((reason) => (
        <li key={reason}>{RISK_LABELS[reason]}</li>
      ))}
    </ul>
  );
}
