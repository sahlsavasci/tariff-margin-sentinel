import { ClipboardCheck, Percent, Route, Wallet } from "lucide-react";
import { formatInteger, formatPercent, formatRupiah } from "@/lib/format";
import type { Kpis, RouteRow } from "./data";

const TIER_LABELS = { STANDARD: "standar", STRATEGIC: "strategis" };

const clientsPerTier = (routes: RouteRow[]) =>
  Object.entries(TIER_LABELS)
    .map(([tier, label]) => {
      const clients = new Set(routes.filter((r) => r.client_tier === tier).map((r) => r.client_name));
      return `${formatInteger(clients.size)} ${label}`;
    })
    .join(", ");

const lowestMargin = (routes: RouteRow[]) => {
  const [lowest] = [...routes].sort((a, b) => a.current_gross_margin_pct - b.current_gross_margin_pct);
  return lowest ? `Terendah ${lowest.route_id}, ${formatPercent(lowest.current_gross_margin_pct)}` : "Belum ada rute";
};

export function KpiCards({ kpis, routes }: { kpis: Kpis; routes: RouteRow[] }) {
  // accent mewarnai garis bawah, ikon, dan latar kotak ikon lewat currentColor.
  const cards = [
    {
      label: "Total Rute",
      value: formatInteger(kpis.total_routes),
      note: `Klien: ${clientsPerTier(routes)}`,
      Icon: Route,
      accent: "text-[#2B4C7E]",
    },
    {
      label: "Rata-rata Margin Kotor",
      value: formatPercent(kpis.avg_gross_margin_pct, 1),
      note: lowestMargin(routes),
      Icon: Percent,
      accent: "text-[#0F2942]",
    },
    {
      label: "Laba Kotor Bulanan",
      value: formatRupiah(kpis.total_monthly_gross_profit),
      note: "Tarif dikurangi biaya, semua rute",
      Icon: Wallet,
      accent: "text-[#475569]",
    },
    {
      label: "Menunggu Persetujuan",
      value: formatInteger(kpis.pending_approvals_count),
      note: kpis.pending_approvals_count > 0 ? "Perlu keputusan" : "Belum ada usulan tarif",
      Icon: ClipboardCheck,
      accent: "text-[#64748B]",
    },
  ];

  return (
    // Kolom Laba (auto) mengikuti isinya, supaya Rupiah penuh muat satu baris di 1024 px.
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_1fr]">
      {cards.map(({ label, value, note, Icon, accent }) => (
        // dt tetap pertama di HTML; order-first hanya memindahkan angka ke atas secara visual.
        // flex-wrap dan 7vw baru bekerja saat teks browser diperbesar, supaya Rupiah tidak terpotong.
        <div key={label} className={`flex flex-col rounded-md border-b-2 border-current bg-white p-4 shadow-sm ${accent}`}>
          <dt className="mt-3 text-sm text-[#0F2942]">{label}</dt>
          <dd className="order-first flex flex-wrap items-center gap-x-3 gap-y-2 text-[min(1.25rem,7vw)] leading-7 font-medium whitespace-nowrap text-[#0F2942] tabular-nums">
            <span className={`flex size-10 shrink-0 items-center justify-center rounded-md bg-current/10 ${accent}`}>
              <Icon aria-hidden="true" className="size-5" />
            </span>
            {value}
          </dd>
          <dd className="mt-1 text-xs text-[#475569]">{note}</dd>
        </div>
      ))}
    </dl>
  );
}
