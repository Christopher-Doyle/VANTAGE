import { NextResponse } from "next/server";
import { getConfig } from "@/lib/server/config";
import { getDb } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { buildInfo } from "@/lib/server/version";

export const dynamic = "force-dynamic";

async function ping(store: "owner" | "demo"): Promise<"ok" | "unavailable"> {
  try {
    await getDb(store).$queryRaw`SELECT 1`;
    return "ok";
  } catch (error) {
    log.warn("health.dependency_unavailable", { store, errorName: (error as Error).name });
    return "unavailable";
  }
}

/** Readiness: database connectivity plus version and build SHA. Never exposes secrets. */
export async function GET() {
  const config = getConfig();
  const checks: Record<string, "ok" | "unavailable" | "disabled"> = {
    ownerDatabase: config.DEMO_MODE ? "disabled" : await ping("owner"),
    demoDatabase: config.DEMO_DATABASE_URL ? await ping("demo") : "disabled",
  };
  const ready = Object.values(checks).every((value) => value !== "unavailable");
  return NextResponse.json(
    {
      status: ready ? "ready" : "not_ready",
      mode: config.DEMO_MODE ? "demo" : "owner",
      checks,
      ...buildInfo(),
    },
    { status: ready ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
