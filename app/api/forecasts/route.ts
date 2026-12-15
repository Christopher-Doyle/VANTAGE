import { errors, json, readJson } from "@/lib/server/http";
import { forecastBodySchema, runForecast } from "@/lib/server/repos/forecasts";
import { route } from "@/lib/server/route";

/**
 * Projects an account's balance 30, 60 or 90 days ahead with an optional scenario.
 * Computing is read-only and open to the demo; saving a run is for the owner only.
 */
export const POST = route("session", async ({ request, session, correlationId }) => {
  const body = forecastBodySchema.parse(await readJson(request, 8_192));
  if (body.save && session.isDemo) {
    throw errors.forbidden("Saving projections is turned off in the synthetic demo.");
  }
  const response = await runForecast({
    db: session.db,
    userId: session.userId,
    body,
    correlationId,
  });
  return json(response, { status: response.savedRun ? 201 : 200, correlationId });
});
