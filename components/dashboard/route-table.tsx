import { Fragment, type ReactNode } from "react";
import { formatPercent, formatRupiah, formatTrips } from "@/lib/format";
import type { RouteRow } from "./data";

type Column = { label: string; numeric?: boolean; cell: (route: RouteRow) => ReactNode };

// "Cikarang/Karawang" boleh turun baris setelah garis miring; tanpa ini tabel
// melewati kotaknya di lebar 640 px.
const breakAfterSlash = (text: string) =>
  text.split("/").map((part, i) => (
    <Fragment key={part}>
      {i > 0 && (
        <>
          /<wbr />
        </>
      )}
      {part}
    </Fragment>
  ));

const stacked = (top: string, bottom: ReactNode) => (
  <>
    <span className="block font-medium">{top}</span>
    <span className="block text-[#475569]">{bottom}</span>
  </>
);

// Dipakai bersama oleh tabel (>= 640 px) dan kartu (< 640 px) supaya isinya selalu sama.
const COLUMNS: Column[] = [
  { label: "Rute", cell: (r) => stacked(r.route_id, breakAfterSlash(r.route_name)) },
  { label: "Klien", cell: (r) => stacked(r.client_name, r.client_tier) },
  { label: "Layanan", cell: (r) => r.service_type },
  { label: "Tarif Saat Ini", numeric: true, cell: (r) => formatRupiah(r.current_freight_rate) },
  { label: "Biaya per Trip", numeric: true, cell: (r) => formatRupiah(r.costs.total_base_cost) },
  { label: "Margin Kotor", numeric: true, cell: (r) => formatPercent(r.current_gross_margin_pct) },
  { label: "Batas Kenaikan", numeric: true, cell: (r) => formatPercent(r.max_rate_increase_pct) },
  { label: "Trip per Bulan", numeric: true, cell: (r) => formatTrips(r.monthly_trips_baseline) },
];

const align = (column: Column) => (column.numeric ? "text-right tabular-nums" : "text-left");

export function RouteTable({ routes }: { routes: RouteRow[] }) {
  return (
    <>
      <table className="hidden w-full text-xs sm:table lg:text-sm">
        <caption className="sr-only">Daftar rute dengan tarif, biaya, dan margin saat ini</caption>
        <thead>
          <tr className="border-b border-[#CBD5E1] text-[#475569]">
            {COLUMNS.map((column) => (
              <th key={column.label} scope="col" className={`px-1 py-1.5 align-bottom font-medium lg:px-2 lg:py-2 ${align(column)}`}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {routes.map((route) => (
            <tr key={route.route_id} className="border-b border-[#CBD5E1] last:border-b-0">
              {COLUMNS.map((column) => (
                <td key={column.label} className={`px-1 py-1.5 align-top lg:px-2 lg:py-2 ${align(column)}`}>
                  {column.cell(route)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="space-y-3 sm:hidden">
        {routes.map((route) => (
          <li key={route.route_id} className="rounded-md border border-[#CBD5E1] p-3">
            <dl className="space-y-2 text-sm">
              {COLUMNS.map((column) => (
                <div key={column.label} className="flex justify-between gap-4">
                  <dt className="shrink-0 text-[#475569]">{column.label}</dt>
                  <dd className="min-w-0 text-right tabular-nums">{column.cell(route)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
