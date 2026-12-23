import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Tables } from "@/integrations/supabase/types";
import { encodeVisitNoteWithOutcome } from "./domain-architecture";
import { hasPermission, resolveOrderStage } from "./operations-platform";
import { resolveUserOperationalRoleOnServer } from "./rbac.server";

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

    const noteText = visitId ? (input.notes?.trim() || null) : null;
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

    const { error: finalizeStatusError } = await supabaseAdmin
      .from("orders")
      .update({ status: "submitted" })
      .eq("id", order.id);

    if (finalizeStatusError) throw finalizeStatusError;

    // Auto-complete the linked visit and stop without requiring a separate "Mark as seen" step.
    if (visitId && visitRow) {
      const now = new Date().toISOString();
      const { error: visitCompleteError } = await supabaseAdmin
        .from("route_visits")
        .update({
          status: "completed",
          started_at: visitRow.started_at ?? now,
          completed_at: now,
          notes: encodeVisitNoteWithOutcome("com_encomenda", noteText ?? visitRow.notes),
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
  if (caller.isAdmin) {
    throw new Error("Apenas a equipa autorizada pode concluir a entrega pela etapa 09.");
  }
  if (!hasPermission(caller.operationalRole, "orders.confirm_delivery")) {
    throw new Error("Apenas o Administrador ou a Equipa de Entrega podem confirmar a entrega.");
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
  if (order.status !== "submitted") {
    throw new Error("Apenas encomendas em andamento podem ser marcadas como concluídas.");
  }
  const currentStage = resolveOrderStage(order.status, order.notes);
  if (currentStage !== "saiu_entrega") {
    throw new Error(
      "A encomenda precisa de passar pela expedição (etapa 08) antes de ser concluída.",
    );
  }

  const { error: updateError } = await supabaseAdmin
    .from("orders")
    .update({ status: "completed", updated_at: new Date().toISOString() })
    .eq("id", orderId);

  if (updateError) throw updateError;
  return { mode: "server", orderId };
}
