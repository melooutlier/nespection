import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const saveRouteStopsOrderSchema = z.object({
  routeId: z.string().trim().min(1).max(120),
  orderedVisitIds: z.array(z.string().trim().min(1).max(120)).min(1).max(500),
});

export const saveRouteStopsOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveRouteStopsOrderSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { saveRouteStopsOrderOnServer } = await import("./routes.server");
    return saveRouteStopsOrderOnServer(context.userId, data);
  });
