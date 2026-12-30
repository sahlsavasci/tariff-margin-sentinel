import type { ReactNode } from "react";
import { ApprovalGate } from "@/components/dashboard/approval-gate";
import { getDashboardData, getPendingStaging } from "@/components/dashboard/data";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { RouteTable } from "@/components/dashboard/route-table";
import { ScenarioPanel } from "@/components/dashboard/scenario-panel";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-6 rounded-lg border border-[#CBD5E1] bg-white p-4">
      <h2 id={id} className="mb-2 text-lg font-medium">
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
  const staging = getPendingStaging();

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <header className="border-b border-[#CBD5E1] pb-4">
        <h1 className="text-2xl font-medium">Tariff &amp; Margin Sentinel</h1>
      </header>
      {/* Tanpa Section: kartu KPI berdiri langsung di atas latar halaman. */}
      <section aria-labelledby="ringkasan" className="mt-6">
        <h2 id="ringkasan" className="sr-only">
          Ringkasan
        </h2>
        {/* Fixture rute dan staging terpisah: tanpa ini KPI bilang 0 di atas daftar usulan. */}
        <KpiCards kpis={{ ...kpis, pending_approvals_count: staging.length }} routes={routes} />
      </section>
      <Section id="skenario" title="Skenario Biaya">
        <ScenarioPanel />
      </Section>
      <Section id="jejak" title="Jejak Eksekusi Agen">
        <Placeholder text="Jejak agen akan tampil setelah simulasi berjalan." />
      </Section>
      <Section id="approval" title="Approval Gate">
        <ApprovalGate staging={staging} routes={routes} />
      </Section>
      <Section id="rute" title="Tabel Rute">
        <RouteTable routes={routes} />
      </Section>
    </main>
  );
}
