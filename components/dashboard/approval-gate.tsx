import type { RouteRow, StagingItem } from "./data";
import { HighRiskCard } from "./high-risk-card";
import { LowRiskList } from "./low-risk-list";

export function ApprovalGate({ staging, routes }: { staging: StagingItem[]; routes: RouteRow[] }) {
  if (staging.length === 0) {
    return <p className="text-sm text-[#475569]">Belum ada usulan tarif yang menunggu persetujuan.</p>;
  }

  const routeById = new Map(routes.map((route) => [route.route_id, route]));
  // rate_staging.route_id adalah foreign key ke routes, jadi rutenya selalu ada.
  const items = staging.map((s) => ({ staging: s, route: routeById.get(s.route_id)! }));
  const low = items.filter(({ staging: s }) => s.risk_level === "LOW_RISK");
  const high = items.filter(({ staging: s }) => s.risk_level === "HIGH_RISK");

  return (
    <div className="space-y-6">
      <p className="text-sm text-[#475569]">
        Contoh data. Keputusan belum bisa disimpan sampai API persetujuan tersambung.
      </p>
      {low.length > 0 && <LowRiskList items={low} />}
      {high.length > 0 && (
        <section aria-labelledby="perlu-tinjauan">
          <h3 id="perlu-tinjauan" className="font-medium">
            Perlu ditinjau satu per satu ({high.length})
          </h3>
          <div className="mt-3 space-y-4">
            {high.map(({ staging: s, route }, i) => (
              <HighRiskCard key={s.staging_id} staging={s} route={route} defaultOpen={i === 0} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
