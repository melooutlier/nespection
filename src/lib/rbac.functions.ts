import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const operationalRoleSchema = z.enum(["vendedor", "armazem_responsavel"]);

const orderStageSchema = z.enum([
  "iniciado",
  "pendente_primavera",
  "pendente_aprovacao",
  "faturado",
  "recebido_armazem",
  "em_preparacao",
  "pronto_entrega",
  "saiu_entrega",
  "concluido",
]);

const deliveryConditionSchema = z.enum(["completa", "parcial", "devolucao", "atraso"]);
const exceptionTypeSchema = z.enum([
  "rejeicao",
  "rutura_stock",
  "entrega_parcial",
  "devolucao",
  "atraso",
]);

export const getMyPermissionsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { getMyPermissionsOnServer } = await import("./rbac.server");
    return getMyPermissionsOnServer(context.userId);
  });

export const listOperationalRolesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listOperationalRolesOnServer } = await import("./rbac.server");
    return listOperationalRolesOnServer(context.userId);
  });

export const setUserOperationalRoleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        targetUserId: z.string().trim().min(1).max(120),
        operationalRole: operationalRoleSchema,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { setUserOperationalRoleOnServer } = await import("./rbac.server");
    return setUserOperationalRoleOnServer(context.userId, data);
  });

export const listProductStockFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listProductStockOnServer } = await import("./rbac.server");
    return listProductStockOnServer(context.userId);
  });

export const saveProductStockFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      records: z.array(z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(0),
        lowThreshold: z.number().int().min(0),
      })).min(1).max(1000),
    }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { saveProductStockOnServer } = await import("./rbac.server");
    return saveProductStockOnServer(context.userId, data.records);
  });

export const listOperationalOrdersFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listOperationalOrdersOnServer } = await import("./rbac.server");
    return listOperationalOrdersOnServer(context.userId);
  });

export const advanceOrderStageFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().trim().min(1).max(120),
        nextStage: orderStageSchema,
        note: z.string().max(1500).optional(),
        expectedDeliveryDate: z
          .string()
          .trim()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        invoiceNumber: z.string().trim().max(80).optional(),
        assignedDeliveryUserId: z.string().trim().max(120).optional(),
        assignedDeliveryUserName: z.string().trim().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { advanceOrderStageOnServer } = await import("./rbac.server");
    return advanceOrderStageOnServer(context.userId, data);
  });

export const rejectOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().trim().min(1).max(120),
        reason: z.string().trim().min(1).max(1000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { rejectOrderOnServer } = await import("./rbac.server");
    return rejectOrderOnServer(context.userId, data);
  });

export const sendOrderToWarehouseFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().trim().min(1).max(120),
        assignedWarehouseUserId: z.string().trim().max(120).optional(),
        assignedWarehouseUserName: z.string().trim().max(120).optional(),
        note: z.string().trim().max(1000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { sendOrderToWarehouseOnServer } = await import("./rbac.server");
    return sendOrderToWarehouseOnServer(context.userId, data);
  });

export const confirmOrderDeliveryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().trim().min(1).max(120),
        receivedBy: z.string().trim().min(1).max(140),
        confirmedAt: z.string().trim().min(1).max(80),
        condition: deliveryConditionSchema,
        notes: z.string().trim().max(1000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { confirmOrderDeliveryOnServer } = await import("./rbac.server");
    return confirmOrderDeliveryOnServer(context.userId, data);
  });

export const recordOrderExceptionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().trim().min(1).max(120),
        type: exceptionTypeSchema,
        reason: z.string().trim().min(1).max(1000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { recordOrderExceptionOnServer } = await import("./rbac.server");
    return recordOrderExceptionOnServer(context.userId, data);
  });

export const updateExpectedDeliveryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        orderId: z.string().trim().min(1).max(120),
        date: z.string().trim().max(20),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { updateExpectedDeliveryOnServer } = await import("./rbac.server");
    return updateExpectedDeliveryOnServer(context.userId, data);
  });
