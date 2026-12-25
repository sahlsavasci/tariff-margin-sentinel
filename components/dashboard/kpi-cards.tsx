import { formatInteger, formatPercent, formatRupiah } from "@/lib/format";
import type { Kpis } from "./data";

export function KpiCards({ kpis }: { kpis: Kpis }) {
  const cards = [
    { label: "Total Rute", value: formatInteger(kpis.total_routes) },
    { label: "Rata-rata Margin Kotor", value: formatPercent(kpis.avg_gross_margin_pct, 1) },
    { label: "Laba Kotor Bulanan", value: formatRupiah(kpis.total_monthly_gross_profit) },
    { label: "Menunggu Persetujuan", value: formatInteger(kpis.pending_approvals_count) },
  ];

  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div key={card.label} className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-3">
          <dt className="text-sm text-[#475569]">{card.label}</dt>
          <dd className="mt-1 text-right text-xl font-semibold tabular-nums">{card.value}</dd>
        </div>
      ))}
    </dl>
  );
}
