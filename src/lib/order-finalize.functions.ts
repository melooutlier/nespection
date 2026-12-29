import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const submitOrderSchema = z.object({
  companyId: z.string().min(1).max(100).optional(),
  newCompanyName: z.string().trim().min(1).max(140).optional(),
  routeVisitId: z.string().min(1).max(100).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(100),
        productCode: z.string().min(1).max(100),
        productName: z.string().min(1).max(300),
        unit: z.string().min(1).max(40),
        quantity: z.number().positive(),
      }),
    )
    .min(1),
});

export const submitOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => submitOrderSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { submitOrderOnServer } = await import("./order-finalize.server");
    return submitOrderOnServer(context.userId, data);
  });

export const completeOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().min(1).max(100),
        idempotencyKey: z.string().trim().min(8).max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { completeOrderOnServer } = await import("./order-finalize.server");
    return completeOrderOnServer(context.userId, data.orderId);
  });
