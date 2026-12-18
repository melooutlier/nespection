import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const manageZoneSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    area: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("update"),
    id: z.string().min(1).max(100),
    area: z.string().trim().min(1).max(120),
    name: z.string().trim().min(1).max(120),
  }),
  z.object({
    action: z.literal("toggle"),
    id: z.string().min(1).max(100),
    active: z.boolean(),
  }),
  z.object({
    action: z.literal("delete"),
    id: z.string().min(1).max(100),
  }),
]);

export const manageZoneFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => manageZoneSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { manageZoneOnServer } = await import("./zones.server");
    return manageZoneOnServer(context.userId, data);
  });
