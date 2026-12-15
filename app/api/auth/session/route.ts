import { json } from "@/lib/server/http";
import { route } from "@/lib/server/route";

export const GET = route("session", async ({ session, correlationId }) =>
  json(
    { user: { email: session.email }, isDemo: session.isDemo, csrfToken: session.csrfToken },
    { correlationId },
  ),
);
