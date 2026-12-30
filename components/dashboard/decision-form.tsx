"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatBp, formatRupiah, formatSignedBp, formatTrips, parseRupiahInput } from "@/lib/format";
import type { DecisionAction, RouteCostSnapshot } from "@/lib/schemas";
import type { StagingItem } from "./data";
import { FIELD, Field, NOT_CONNECTED } from "./field";
import { RiskList } from "./staging-labels";
import { decisionErrors, previewAdjust } from "./staging-review";

const ACTIONS: { action: DecisionAction; label: string }[] = [
  { action: "APPROVED", label: "Approve" },
  { action: "ADJUSTED", label: "Adjust Tarif" },
  { action: "REJECTED", label: "Reject" },
];

const UNCHECKED = { rate: false, maker: false, notes: false };

export function DecisionForm({ staging, snapshot }: { staging: StagingItem; snapshot: RouteCostSnapshot }) {
  const [action, setAction] = useState<DecisionAction | null>(null);
  const [rate, setRate] = useState(formatRupiah(staging.proposed_rate));
  const [maker, setMaker] = useState("");
  const [notes, setNotes] = useState("");
  // Error baru tampil setelah kolomnya ditinggalkan atau tombol simpan ditekan.
  const [checked, setChecked] = useState(UNCHECKED);
  const [submitted, setSubmitted] = useState(false);

  const id = (name: string) => `${staging.route_id}-${name}`;

  const choose = (next: DecisionAction) => {
    setAction(next === action ? null : next);
    setChecked(UNCHECKED);
    setSubmitted(false);
  };

  const errors = action ? decisionErrors(staging, { action, rate, maker, notes }) : {};
  const valid = !errors.rate && !errors.maker && !errors.notes;
  const check = (name: keyof typeof UNCHECKED) => () => setChecked((now) => ({ ...now, [name]: true }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked({ rate: true, maker: true, notes: true });
    setSubmitted(true);
  };

  const parsedRate = parseRupiahInput(rate);
  const preview = action === "ADJUSTED" && !errors.rate && parsedRate !== null && previewAdjust(staging, snapshot, parsedRate);

  return (
    <>
      <div
        role="group"
        aria-label={`Keputusan untuk ${staging.route_id}`}
        className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-[#CBD5E1] bg-white px-4 py-3 sm:static sm:mx-0 sm:px-0 sm:pb-0"
      >
        {ACTIONS.map((a) => (
          <Button
            key={a.action}
            variant="outline"
            aria-pressed={action === a.action}
            onClick={() => choose(a.action)}
            className="h-11 grow border-[#64748B] px-1 aria-pressed:border-[#0F2942] aria-pressed:bg-[#0F2942] aria-pressed:text-white sm:grow-0 sm:px-4"
          >
            {a.label}
          </Button>
        ))}
      </div>

      {action && (
        <form key={action} onSubmit={submit} noValidate className="space-y-4">
          {action === "ADJUSTED" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={id("tarif")} label="Tarif baru per trip" error={checked.rate ? errors.rate : undefined}>
                {(props) => (
                  <input {...props} autoFocus inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value)} onBlur={check("rate")} className={`${FIELD} text-right tabular-nums`} />
                )}
              </Field>
              <div aria-live="polite" className="text-sm">
                <p className="mb-1 font-medium">Pratinjau</p>
                {preview ? (
                  <dl className="space-y-1">
                    {[
                      ["Perubahan tarif", formatSignedBp(preview.rate_change_bp)],
                      ["Margin", formatBp(preview.margin_bp)],
                      ["Trip per bulan", formatTrips(preview.projected_trips)],
                      ["Laba kotor per bulan", formatRupiah(preview.monthly_gross_profit)],
                      ["Risiko", <RiskList key="risiko" reasons={preview.risk_reasons} />],
                    ].map(([label, value]) => (
                      <div key={String(label)} className="flex justify-between gap-4">
                        <dt className="shrink-0 text-[#475569]">{label}</dt>
                        <dd className="text-right tabular-nums">{value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-[#475569]">Muncul setelah tarif valid.</p>
                )}
              </div>
            </div>
          )}
          <Field id={id("penyetuju")} label="Nama penyetuju" error={checked.maker ? errors.maker : undefined} className="sm:w-72">
            {(props) => (
              <input {...props} autoFocus={action !== "ADJUSTED"} autoComplete="name" value={maker} onChange={(e) => setMaker(e.target.value)} onBlur={() => maker && check("maker")()} className={FIELD} />
            )}
          </Field>
          <Field id={id("catatan")} label="Catatan keputusan (wajib)" error={checked.notes ? errors.notes : undefined}>
            {(props) => (
              <textarea {...props} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes && check("notes")()} className={`${FIELD} h-auto py-2`} />
            )}
          </Field>
          <Button type="submit" className="h-11 bg-[#0F2942] px-4 hover:bg-[#2B4C7E]">
            Simpan Keputusan
          </Button>
          {submitted && valid && (
            <p role="status" className="text-sm">
              {NOT_CONNECTED}
            </p>
          )}
        </form>
      )}
    </>
  );
}
