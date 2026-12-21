import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const deleteCompanySchema = z.object({
  id: z.string().min(1).max(100),
  cascade: z.boolean().optional(),
});

export const deleteCompanyFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => deleteCompanySchema.parse(input))
  .handler(async ({ data, context }) => {
    const { deleteCompanyOnServer } = await import("./companies.server");
    return deleteCompanyOnServer(context.userId, data);
  });
