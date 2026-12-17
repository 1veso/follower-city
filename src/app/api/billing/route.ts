import { billingMode, UPGRADES } from "@/lib/billing";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET() {
  const mode = billingMode();
  return Response.json({
    enabled: mode !== "off",
    mode,
    catalog: mode === "off" ? [] : UPGRADES,
  });
}
