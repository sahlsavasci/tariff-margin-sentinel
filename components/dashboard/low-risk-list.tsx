"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatPercent, formatRupiah, formatSignedPercent } from "@/lib/format";
import type { RouteRow, StagingItem } from "./data";
import { FIELD, Field, NOT_CONNECTED } from "./field";
import { makerError } from "./staging-review";

export function LowRiskList({ items }: { items: { staging: StagingItem; route: RouteRow }[] }) {
  const [maker, setMaker] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const error = submitted ? makerError(maker) : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
  };

  return (
    <section aria-labelledby="risiko-rendah">
      <h3 id="risiko-rendah" className="font-medium">
        Risiko rendah ({items.length})
      </h3>
      <p className="text-sm text-[#475569]">Margin minimum pulih dan kenaikan masih di dalam batas kontrak.</p>
      <ul className="mt-3 divide-y divide-[#CBD5E1] border-y border-[#CBD5E1]">
        {items.map(({ staging, route }) => (
          <li key={staging.staging_id} className="grid gap-x-6 gap-y-2 py-3 text-sm sm:grid-cols-[1fr_auto_auto]">
            <div>
              <h4 className="font-medium">
                {staging.route_id} {route.route_name}
              </h4>
              <p className="text-[#475569]">{route.client_name}</p>
            </div>
            <Change
              label="Tarif"
              from={formatRupiah(staging.old_rate)}
              to={`${formatRupiah(staging.proposed_rate)} (${formatSignedPercent(staging.rate_change_pct)})`}
            />
            <Change
              label="Margin"
              from={formatPercent(staging.stressed_margin_pct)}
              to={formatPercent(staging.proposed_margin_pct)}
            />
          </li>
        ))}
      </ul>
      <form onSubmit={submit} noValidate className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start">
        <Field id="penyetuju-massal" label="Nama penyetuju" error={error} className="sm:w-72">
          {(props) => (
            <input {...props} autoComplete="name" value={maker} onChange={(e) => setMaker(e.target.value)} className={FIELD} />
          )}
        </Field>
        <Button type="submit" className="h-11 bg-[#0F2942] px-4 hover:bg-[#2B4C7E] sm:mt-6">
          Approve Semua Low-Risk
        </Button>
      </form>
      {submitted && !error && (
        <p role="status" className="mt-2 text-sm">
          {NOT_CONNECTED}
        </p>
      )}
    </section>
  );
}

function Change({ label, from, to }: { label: string; from: string; to: string }) {
  return (
    <dl className="flex justify-between gap-4 tabular-nums sm:block sm:text-right">
      <dt className="text-[#475569]">{label}</dt>
      <dd className="text-right">
        <span className="sr-only">dari </span>
        <span className="text-[#475569]">{from}</span> <span aria-hidden="true">→</span>
        <span className="sr-only"> menjadi</span> <span className="font-medium">{to}</span>
      </dd>
    </dl>
  );
}
