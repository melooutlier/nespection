import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const createRouteSchema = z.object({
  routeDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Data da rota inválida."),
  assignedUserId: z.string().trim().min(1).max(120),
  name: z.string().trim().max(200).nullable().optional(),
  companyIds: z.array(z.string().trim().min(1).max(120)).min(1).max(500),
  replaceExisting: z.boolean().optional(),
});

const saveRouteStopsOrderSchema = z.object({
  routeId: z.string().trim().min(1).max(120),
  orderedVisitIds: z.array(z.string().trim().min(1).max(120)).min(1).max(500),
});

export const createRouteFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => createRouteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { createOrUpdateRouteOnServer } = await import("./routes.server");
    return createOrUpdateRouteOnServer(context.userId, data);
  });

export const saveRouteStopsOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => saveRouteStopsOrderSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { saveRouteStopsOrderOnServer } = await import("./routes.server");
    return saveRouteStopsOrderOnServer(context.userId, data);
  });
