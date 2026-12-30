import { AgentRunPoller } from "@/components/agent-run-poller";
import { Button } from "@/components/ui/button";

// Urutan mengikuti PRD Bagian 11. Placeholder saja; data menyusul di fase berikutnya.
const SECTIONS = [
  { id: "ringkasan", title: "Ringkasan", text: "Data KPI akan tampil di sini." },
  { id: "skenario", title: "Skenario Biaya", text: "Belum ada simulasi, pilih preset" },
  { id: "jejak", title: "Jejak Eksekusi Agen", text: "Jejak agen akan tampil setelah simulasi berjalan." },
  { id: "approval", title: "Approval Gate", text: "Belum ada usulan tarif yang menunggu persetujuan." },
  { id: "rute", title: "Tabel Rute", text: "Daftar rute akan tampil di sini." },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-3 border-b border-[#CBD5E1] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">Tariff &amp; Margin Sentinel</h1>
        <Button disabled>Jalankan Simulasi</Button>
      </header>
      {SECTIONS.map((s) => (
        <section
          key={s.id}
          aria-labelledby={s.id}
          className="mt-4 rounded-lg border border-[#CBD5E1] bg-white p-4"
        >
          <h2 id={s.id} className="text-lg font-semibold">
            {s.title}
          </h2>
          {s.id === "jejak" ? (
            <AgentRunPoller />
          ) : (
            <p className="mt-1 text-sm text-[#475569]">{s.text}</p>
          )}
        </section>
      ))}
    </main>
  );
}
