import type { ReactNode } from "react";
import { getDashboardData } from "@/components/dashboard/data";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { RouteTable } from "@/components/dashboard/route-table";
import { ScenarioPanel } from "@/components/dashboard/scenario-panel";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-4 rounded-lg border border-[#CBD5E1] bg-white p-4">
      <h2 id={id} className="mb-2 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Placeholder = ({ text }: { text: string }) => <p className="text-sm text-[#475569]">{text}</p>;

// Urutan mengikuti PRD Bagian 11.
export default function Home() {
  const { kpis, routes } = getDashboardData();

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <header className="border-b border-[#CBD5E1] pb-4">
        <h1 className="text-2xl font-semibold">Tariff &amp; Margin Sentinel</h1>
      </header>
      <Section id="ringkasan" title="Ringkasan">
        <KpiCards kpis={kpis} />
      </Section>
      <Section id="skenario" title="Skenario Biaya">
        <ScenarioPanel />
      </Section>
      <Section id="jejak" title="Jejak Eksekusi Agen">
        <Placeholder text="Jejak agen akan tampil setelah simulasi berjalan." />
      </Section>
      <Section id="approval" title="Approval Gate">
        <Placeholder text="Belum ada usulan tarif yang menunggu persetujuan." />
      </Section>
      <Section id="rute" title="Tabel Rute">
        <RouteTable routes={routes} />
      </Section>
    </main>
  );
}
