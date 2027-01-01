import { ChevronDown, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { formatBp, formatPercent, formatRupiah, formatSignedBp, formatSignedPercent, formatTrips } from "@/lib/format";
import type { RouteOption } from "@/lib/schemas";
import type { RouteRow, StagingItem } from "./data";
import { DecisionForm } from "./decision-form";
import { ProfitCurve } from "./profit-curve";
import { OPTION_LABELS, RISK_LABELS, RiskList } from "./staging-labels";
import { stagingCurve, toSnapshot } from "./staging-review";

const COLUMNS: { label: string; numeric?: boolean; cell: (option: RouteOption) => ReactNode }[] = [
  { label: "Tarif", numeric: true, cell: (o) => formatRupiah(o.rate) },
  { label: "Perubahan", numeric: true, cell: (o) => formatSignedBp(o.rate_change_bp) },
  { label: "Margin", numeric: true, cell: (o) => formatBp(o.margin_bp) },
  { label: "Trip per bulan", numeric: true, cell: (o) => formatTrips(o.projected_trips) },
  { label: "Laba per bulan", numeric: true, cell: (o) => formatRupiah(o.monthly_gross_profit) },
  {
    label: "Risiko",
    cell: (o) => <RiskList reasons={o.risk_reasons} />,
  },
];

function OptionName({ option, staging }: { option: RouteOption; staging: StagingItem }) {
  const { letter, label } = OPTION_LABELS[option.option];
  const tags = [
    option.option === staging.selected_option && "Usulan",
    option.option === staging.default_option && "Default",
  ].filter(Boolean);
  return (
    <>
      <span className="block font-medium">
        {letter}. {label}
      </span>
      <span className="block text-xs text-[#475569]">
        {option.option}
        {tags.length > 0 && <strong className="font-semibold text-[#2B4C7E]"> · {tags.join(", ")}</strong>}
      </span>
    </>
  );
}

function OptionsTable({ staging }: { staging: StagingItem }) {
  const highlight = (o: RouteOption) => (o.option === staging.selected_option ? "bg-[#2B4C7E]/8" : "");
  return (
    <>
      <table className="hidden w-full text-xs md:table lg:text-sm">
        <caption className="sr-only">Perbandingan tiga opsi tarif untuk {staging.route_id}</caption>
        <thead>
          <tr className="border-b border-[#CBD5E1] text-[#475569]">
            <th scope="col" className="p-2 text-left align-bottom font-medium">
              Opsi
            </th>
            {COLUMNS.map((c) => (
              <th key={c.label} scope="col" className={`p-2 align-bottom font-medium ${c.numeric ? "text-right" : "text-left"}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {staging.evaluated_options.map((o) => (
            <tr key={o.option} className={`border-b border-[#CBD5E1] last:border-b-0 ${highlight(o)}`}>
              <th scope="row" className="p-2 text-left align-top font-normal">
                <OptionName option={o} staging={staging} />
              </th>
              {COLUMNS.map((c) => (
                <td key={c.label} className={`p-2 align-top ${c.numeric ? "text-right tabular-nums" : ""}`}>
                  {c.cell(o)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="space-y-3 text-sm md:hidden">
        {staging.evaluated_options.map((o) => (
          <li key={o.option} className={`rounded-md border border-[#CBD5E1] p-3 ${highlight(o)}`}>
            <OptionName option={o} staging={staging} />
            <dl className="mt-2 space-y-1">
              {COLUMNS.map((c) => (
                <div key={c.label} className="flex flex-wrap justify-between gap-x-4">
                  <dt className="shrink-0 text-[#475569]">{c.label}</dt>
                  <dd className="ml-auto text-right tabular-nums">{c.cell(o)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

function Metric({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <div className="flex justify-between gap-4 sm:block">
      <dt className="text-[#475569]">{label}</dt>
      <dd className="text-right tabular-nums sm:text-left">
        <span className="block font-semibold">{to}</span>
        <span className="block text-xs text-[#475569]">{from}</span>
      </dd>
    </div>
  );
}

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1 rounded-md border border-[#D97706] bg-[#D97706]/10 px-2 py-0.5 text-xs font-medium">
    {children}
  </span>
);

export function HighRiskCard({ staging, route, defaultOpen }: { staging: StagingItem; route: RouteRow; defaultOpen: boolean }) {
  const snapshot = toSnapshot(staging, route);
  const titleId = `usulan-${staging.route_id}`;

  return (
    <article aria-labelledby={titleId} className="rounded-lg border border-[#D97706] bg-white">
      <details open={defaultOpen} className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 rounded-lg p-4 outline-none focus-visible:ring-3 focus-visible:ring-[#2B4C7E]/50 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 id={titleId} className="font-medium">
                {staging.route_id} {route.route_name}
              </h4>
              <Badge>
                <TriangleAlert aria-hidden="true" className="size-3.5 text-[#D97706]" />
                Perlu Tinjauan
              </Badge>
              {staging.is_agent_override && <Badge>Pilihan agen, bukan default</Badge>}
            </div>
            <p className="mt-1 text-sm text-[#475569]">{route.client_name}</p>
            <ul className="mt-1 list-inside list-disc text-sm">
              {staging.risk_reasons.map((reason) => (
                <li key={reason}>{RISK_LABELS[reason]}</li>
              ))}
            </ul>
          </div>
          <ChevronDown aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[#475569] group-open:rotate-180" />
        </summary>

        <div className="space-y-5 px-4 pb-4">
          <dl className="grid gap-x-6 gap-y-2 border-t border-[#CBD5E1] pt-4 text-sm sm:grid-cols-4">
            <Metric
              label="Tarif usulan"
              to={`${formatRupiah(staging.proposed_rate)} (${formatSignedPercent(staging.rate_change_pct)})`}
              from={`Sekarang ${formatRupiah(staging.old_rate)}`}
            />
            <Metric
              label="Margin"
              to={formatPercent(staging.proposed_margin_pct)}
              from={`${formatPercent(staging.stressed_margin_pct)} bila ditahan`}
            />
            <Metric
              label="Trip per bulan"
              to={formatTrips(staging.projected_monthly_trips)}
              from={`Sekarang ${formatTrips(staging.baseline_monthly_trips)}`}
            />
            <Metric
              label="Laba kotor per bulan"
              to={formatRupiah(staging.projected_monthly_gross_profit)}
              from={`${formatRupiah(staging.stressed_monthly_gross_profit)} bila ditahan`}
            />
          </dl>

          <OptionsTable staging={staging} />

          <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
            <ProfitCurve
              points={stagingCurve(staging, snapshot)}
              options={staging.evaluated_options}
              selected={staging.selected_option}
              capPct={route.max_rate_increase_pct}
            />
            <div className="space-y-3 text-sm">
              <div>
                <h5 className="font-medium">Alasan usulan</h5>
                <p className="mt-1">{staging.rationale_template}</p>
              </div>
              <div>
                <h5 className="font-medium">Catatan agen</h5>
                <p className="mt-1">{staging.agent_note}</p>
              </div>
            </div>
          </div>
          <DecisionForm staging={staging} snapshot={snapshot} />
        </div>
      </details>
    </article>
  );
}
