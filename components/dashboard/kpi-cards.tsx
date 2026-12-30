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
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-[1fr_1fr_auto_1fr]">
      {cards.map(({ label, value, note, Icon, accent }) => (
        // Di bawah 640 px: ikon kiri, label dan angka sebaris, keterangan di bawahnya. Mulai 640 px:
        // angka di sebelah ikon. Urutan HTML selalu dt lalu dd; ukuran px dan 5vw menjaga Rupiah tetap
        // utuh di layar 320 px dan saat teks browser diperbesar.
        <div
          key={label}
          className={`relative flex min-h-[72px] flex-wrap content-center items-center gap-x-2 rounded-md border-b-2 border-current bg-white py-2.5 pr-[12px] pl-[64px] shadow-sm sm:flex-col sm:flex-nowrap sm:content-normal sm:items-stretch sm:p-4 ${accent}`}
        >
          <dt className="flex-1 text-sm leading-tight text-[#0F2942] sm:mt-3 sm:flex-none sm:leading-5">{label}</dt>
          <dd className="ml-auto flex items-center gap-3 text-[min(1.25rem,5vw)] leading-7 font-semibold tracking-tight whitespace-nowrap text-[#0F2942] tabular-nums sm:order-first sm:ml-0">
            <span
              className={`absolute top-1/2 left-[12px] flex size-[40px] shrink-0 -translate-y-1/2 items-center justify-center rounded-md bg-current/10 sm:static sm:size-10 sm:translate-y-0 ${accent}`}
            >
              <Icon aria-hidden="true" className="size-5" />
            </span>
            {value}
          </dd>
          <dd className="w-full text-xs text-[#475569] sm:mt-1">{note}</dd>
        </div>
      ))}
    </dl>
  );
}
