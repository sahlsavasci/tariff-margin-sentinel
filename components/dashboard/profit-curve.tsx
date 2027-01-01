"use client";

import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ProfitCurvePoint } from "@/lib/calc";
import { formatPercent, formatRupiah, formatRupiahCompact } from "@/lib/format";
import type { OptionCode, RouteOption } from "@/lib/schemas";
import { OPTION_LABELS } from "./staging-labels";

const AXIS = { fontSize: 11, fill: "#475569" };

type Props = { points: ProfitCurvePoint[]; options: RouteOption[]; selected: OptionCode; capPct: number };

export function ProfitCurve({ points, options, selected, capPct }: Props) {
  const start = points[0].rate;
  const end = points[points.length - 1].rate;
  const cap = options.find((o) => o.option === "CONTRACT_CAPPED")!.rate;

  return (
    <details open className="group/kurva min-w-0">
      <summary className="cursor-pointer text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-[#2B4C7E]/50">
        Laba kotor per bulan menurut tarif
      </summary>
      <p className="mt-1 text-xs text-[#475569]">
        Area abu-abu melewati batas kontrak {formatPercent(capPct)}. Titik A, B, dan H sama dengan opsi di tabel.
      </p>
      <div className="mt-2 h-60">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 20, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#CBD5E1" strokeDasharray="3 3" />
            <ReferenceArea x1={cap} x2={end} fill="#CBD5E1" fillOpacity={0.35} />
            <XAxis
              dataKey="rate"
              type="number"
              domain={[start, end]}
              // Ujung kurva tidak diberi label: lib/calc menghasilkan 3.080.001 untuk 110% dari 2.800.000.
              ticks={[start, cap]}
              // Rupiah penuh: versi ringkas membulatkan 4.725.000 menjadi "4,7 jt".
              tickFormatter={(rate: number) => formatRupiah(rate)}
              interval={0}
              tick={AXIS}
              stroke="#64748B"
            />
            <YAxis
              domain={["auto", "auto"]}
              tickFormatter={(profit: number) => formatRupiahCompact(profit)}
              tick={AXIS}
              width={72}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(profit) => [formatRupiah(Number(profit)), "Laba kotor"]}
              labelFormatter={(rate) => `Tarif ${formatRupiah(Number(rate))}`}
            />
            <ReferenceLine x={cap} stroke="#0F2942" strokeDasharray="4 4" />
            <Line dataKey="monthly_gross_profit" type="linear" stroke="#2B4C7E" strokeWidth={2} dot={false} isAnimationActive={false} />
            {options.map((o) => (
              <ReferenceDot
                key={o.option}
                x={o.rate}
                y={o.monthly_gross_profit}
                r={5}
                fill={o.option === selected ? "#0F2942" : "#FFFFFF"}
                stroke="#0F2942"
                strokeWidth={2}
                label={{ value: OPTION_LABELS[o.option].letter, position: "top", fill: "#0F2942", fontSize: 13, fontWeight: 600 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </details>
  );
}
