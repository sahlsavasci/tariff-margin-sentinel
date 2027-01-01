import routesFixture from "@/fixtures/routes.json";
import stagingFixture from "@/fixtures/staging-pending.json";
import type { OptionCode, RiskLevel, RiskReasonCode, RouteOption } from "@/lib/schemas";

// SEMENTARA: diganti z.infer dari lib/schemas.ts setelah skema response
// GET /api/routes dan GET /api/staging ada (milik Dzulqarnain).
export type RoutesResponse = typeof routesFixture;
export type Kpis = RoutesResponse["kpis"];
export type RouteRow = RoutesResponse["routes"][number];

type StagingFixtureItem = (typeof stagingFixture)["items"][number];
type StagingEnums = {
  default_option: OptionCode;
  selected_option: OptionCode;
  risk_level: RiskLevel;
  risk_reasons: RiskReasonCode[];
  evaluated_options: RouteOption[];
};
export type StagingItem = Omit<StagingFixtureItem, keyof StagingEnums> & StagingEnums;

// Di F7 isinya diganti fetch ke /api/routes; komponen tidak ikut berubah.
export function getDashboardData(): RoutesResponse {
  return routesFixture;
}

// Di F7 diganti fetch ke /api/staging. Cast perlu karena impor JSON melebarkan enum
// menjadi string; isinya diperiksa terhadap skema di tests/data.test.ts.
export function getPendingStaging(): StagingItem[] {
  return stagingFixture.items as StagingItem[];
}
