import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Tables } from "@/integrations/supabase/types";
import { encodeVisitNoteWithOutcome } from "./domain-architecture";
import { hasPermission, resolveOrderStage } from "./operations-platform";
import {
  isMissingProductStockTableError,
  resolveUserOperationalRoleOnServer,
} from "./rbac.server";

export interface SubmitOrderItemInput {
  productId: string;
  productCode: string;
  productName: string;
  unit: string;
  quantity: number;
}

export interface SubmitOrderInput {
  companyId?: string | undefined;
  newCompanyName?: string | undefined;
  routeVisitId?: string | null | undefined;
  notes?: string | null | undefined;
  idempotencyKey?: string | undefined;
  items: SubmitOrderItemInput[];
}

export type SubmitOrderResult =
  | { mode: "client" }
  | {
      mode: "server";
      orderId: string;
      companyId: string;
      provisionalCompany: Tables<"companies"> | null;
    };

export async function submitOrderOnServer(
  userId: string,
  input: SubmitOrderInput,
): Promise<SubmitOrderResult> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return { mode: "client" };
  }

  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (!hasPermission(caller.operationalRole, "orders.create")) {
    throw new Error("O seu perfil não tem permissão para criar ou submeter encomendas.");
  }

  const isAdmin = caller.isAdmin;
  const idempotencyKey = input.idempotencyKey?.trim() || "";
  const idempotencyTag = idempotencyKey ? `[idem:${idempotencyKey}]` : "";

  if (idempotencyTag) {
    const { data: existingIdempotentOrder } = await supabaseAdmin
      .from("orders")
      .select("id, company_id, status")
      .eq("created_by", userId)
      .ilike("notes", `%${idempotencyTag}%`)
      .maybeSingle();

    if (existingIdempotentOrder && existingIdempotentOrder.status !== "draft") {
      return {
        mode: "server",
        orderId: existingIdempotentOrder.id,
        companyId: existingIdempotentOrder.company_id,
        provisionalCompany: null,
      };
    }
  }

  let orderCompanyId = input.companyId?.trim() || "";
  let provisionalCompany: Tables<"companies"> | null = null;
  let createdOrderId: string | null = null;

  try {
    if (orderCompanyId) {
      const { data: existingCompany, error: companyLookupError } = await supabaseAdmin
        .from("companies")
        .select("id, active")
        .eq("id", orderCompanyId)
        .maybeSingle();

      if (companyLookupError) throw companyLookupError;
      if (!existingCompany) {
        throw new Error("Cliente seleccionado não encontrado.");
      }
      if (!existingCompany.active) {
        throw new Error("Este cliente encontra-se desactivado.");
      }
    } else if (input.newCompanyName?.trim()) {
      const normalizedName = input.newCompanyName.trim();
      const { data: existingCompanies, error: searchError } = await supabaseAdmin
        .from("companies")
        .select("*")
        .ilike("name", normalizedName);

      if (searchError) throw searchError;

      const exactMatch = (existingCompanies ?? []).find(
        (company) => company.name.trim().toLocaleLowerCase("pt-MZ") === normalizedName.toLocaleLowerCase("pt-MZ"),
      );

      if (exactMatch) {
        if (!exactMatch.active) {
          throw new Error("Esta empresa encontra-se desactivada.");
        }
        orderCompanyId = exactMatch.id;
      } else {
        const { data: insertedCompany, error: insertCompanyError } = await supabaseAdmin
          .from("companies")
          .insert({
            name: normalizedName,
            short_name: null,
            address: null,
            reference: null,
            zone_id: null,
            active: true,
          })
          .select("*")
          .single();

        if (insertCompanyError || !insertedCompany) {
          throw insertCompanyError ?? new Error("Não foi possível registar a nova empresa.");
        }
        provisionalCompany = insertedCompany;
        orderCompanyId = insertedCompany.id;
      }
    } else {
      throw new Error("Seleccione o cliente da encomenda.");
    }

    const visitId = input.routeVisitId?.trim() || null;
    let visitRow: { id: string; route_id: string; started_at: string | null; notes: string | null } | null = null;
    if (visitId) {
      const { data: loadedVisit, error: visitError } = await supabaseAdmin
        .from("route_visits")
        .select("id, route_id, started_at, notes")
        .eq("id", visitId)
        .maybeSingle();

      if (visitError || !loadedVisit) {
        throw new Error("Paragem da rota não encontrada.");
      }
      visitRow = loadedVisit;

      if (!isAdmin) {
        const { data: routeRow, error: routeError } = await supabaseAdmin
          .from("daily_routes")
          .select("assigned_user_id")
          .eq("id", visitRow.route_id)
          .maybeSingle();

        if (routeError || !routeRow || routeRow.assigned_user_id !== userId) {
          throw new Error("Sem permissão para registar encomenda nesta paragem.");
        }
      }
    }

    const baseNoteText = visitId ? (input.notes?.trim() || "") : "";
    const noteText = [baseNoteText, idempotencyTag].filter(Boolean).join("\n") || null;

    // Verify shared product stock availability before inserting the order.
    const productIds = Array.from(new Set(input.items.map((item) => item.productId)));
    if (productIds.length > 0) {
      const { data: stockRows, error: stockErr } = await supabaseAdmin
        .from("product_stock")
        .select("product_id, quantity")
        .in("product_id", productIds);

      if (stockErr && !isMissingProductStockTableError(stockErr)) {
        throw new Error(stockErr.message || "Não foi possível validar o stock dos produtos.");
      }

      if (!stockErr && stockRows && stockRows.length > 0) {
        const stockByProduct = new Map(stockRows.map((row) => [row.product_id, row.quantity]));
        for (const item of input.items) {
          const available = stockByProduct.get(item.productId);
          if (typeof available === "number" && item.quantity > available) {
            throw new Error(
              available <= 0
                ? `Stock esgotado para "${item.productName}". Actualize o carrinho antes de submeter.`
                : `Stock insuficiente para "${item.productName}" (disponível: ${available}).`,
            );
          }
        }
      }
    }

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .insert({
        company_id: orderCompanyId,
        created_by: userId,
        status: "draft",
        route_visit_id: visitId,
        notes: noteText,
      })
      .select("id")
      .single();

    if (orderError || !order) {
      throw orderError ?? new Error("Não foi possível criar a encomenda.");
    }
    createdOrderId = order.id;

    const rows = input.items.map((item) => ({
      order_id: order.id,
      product_id: item.productId,
      product_code: item.productCode,
      product_name: item.productName,
      unit: item.unit,
      quantity: item.quantity,
    }));

    const { error: itemsError } = await supabaseAdmin.from("order_items").insert(rows);
    if (itemsError) throw itemsError;

    const { data: finalizedOrder, error: finalizeStatusError } = await supabaseAdmin
      .from("orders")
      .update({ status: "submitted", updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();

    if (finalizeStatusError || !finalizedOrder) {
      throw finalizeStatusError ?? new Error("Conflito ao finalizar a encomenda. Tente novamente.");
    }

    // Auto-complete the linked visit and stop without requiring a separate "Mark as seen" step.
    if (visitId && visitRow) {
      const now = new Date().toISOString();
      const { error: visitCompleteError } = await supabaseAdmin
        .from("route_visits")
        .update({
          status: "completed",
          started_at: visitRow.started_at ?? now,
          completed_at: now,
          notes: encodeVisitNoteWithOutcome("com_encomenda", baseNoteText || visitRow.notes),
          updated_at: now,
        })
        .eq("id", visitId);

      if (visitCompleteError) throw visitCompleteError;
    }

    return {
      mode: "server",
      orderId: order.id,
      companyId: orderCompanyId,
      provisionalCompany,
    };
  } catch (error) {
    if (createdOrderId) {
      await supabaseAdmin.from("orders").delete().eq("id", createdOrderId);
    }
    if (provisionalCompany) {
      await supabaseAdmin.from("companies").delete().eq("id", provisionalCompany.id);
    }
    if (error instanceof Error) throw error;
    if (
      error &&
      typeof error === "object" &&
      "message" in error &&
      typeof (error as { message: unknown }).message === "string"
    ) {
      throw new Error((error as { message: string }).message);
    }
    throw new Error("Não foi possível finalizar a encomenda.");
  }
}

export type CompleteOrderResult =
  | { mode: "client" }
  | { mode: "server"; orderId: string };

export async function completeOrderOnServer(
  userId: string,
  orderId: string,
): Promise<CompleteOrderResult> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return { mode: "client" };
  }

  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (!hasPermission(caller.operationalRole, "orders.confirm_delivery")) {
    throw new Error("Apenas o Administrador ou o Armazenista podem confirmar a entrega.");
  }

  const { data: order, error: orderError } = await supabaseAdmin
    .from("orders")
    .select("id, created_by, status, notes")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError) throw orderError;
  if (!order) {
    throw new Error("Encomenda não encontrada.");
  }
  // Idempotent: repeated confirmation taps on an already completed order return safely.
  if (order.status === "completed") {
    return { mode: "server", orderId };
  }
  if (order.status !== "submitted") {
    throw new Error("Apenas encomendas em andamento podem ser marcadas como concluídas.");
  }
  const currentStage = resolveOrderStage(order.status, order.notes);
  if (currentStage !== "saiu_entrega" && !caller.isAdmin) {
    throw new Error(
      "A encomenda precisa de passar pela expedição (etapa 08) antes de ser concluída.",
    );
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("orders")
    .update({ status: "completed", updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("status", "submitted")
    .select("id")
    .maybeSingle();

  if (updateError) throw updateError;
  if (!updated) {
    // Re-check for race winner before throwing.
    const { data: rechecked } = await supabaseAdmin
      .from("orders")
      .select("status")
      .eq("id", orderId)
      .maybeSingle();
    if (rechecked?.status === "completed") {
      return { mode: "server", orderId };
    }
    throw new Error("A encomenda foi actualizada por outro utilizador. Actualize a página.");
  }
  return { mode: "server", orderId };
}
