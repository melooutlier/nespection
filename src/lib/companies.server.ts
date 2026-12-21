import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type DeleteCompanyInput = {
  id: string;
  cascade?: boolean | undefined;
};

export type DeleteCompanyResult =
  | { mode: "client" }
  | {
      mode: "server";
      deleted: boolean;
      orderCount: number;
      visitCount: number;
    };

async function requireAdminOnServer(userId: string) {
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin");

  if (error || !roleRows?.length) {
    throw new Error("Apenas administradores podem eliminar clientes.");
  }
}

export async function deleteCompanyOnServer(
  userId: string,
  input: DeleteCompanyInput,
): Promise<DeleteCompanyResult> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return { mode: "client" };
  }

  await requireAdminOnServer(userId);

  const [ordersRes, visitsRes] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select("id")
      .eq("company_id", input.id),
    supabaseAdmin
      .from("route_visits")
      .select("id", { count: "exact", head: true })
      .eq("company_id", input.id),
  ]);

  if (ordersRes.error) {
    throw new Error(ordersRes.error.message || "Não foi possível verificar as encomendas do cliente.");
  }
  if (visitsRes.error) {
    throw new Error(visitsRes.error.message || "Não foi possível verificar as rotas do cliente.");
  }

  const orderRows = ordersRes.data ?? [];
  const orderCount = orderRows.length;
  const visitCount = visitsRes.count ?? 0;

  if (!input.cascade && (orderCount > 0 || visitCount > 0)) {
    return { mode: "server", deleted: false, orderCount, visitCount };
  }

  if (input.cascade) {
    if (orderRows.length > 0) {
      const orderIds = orderRows.map((row) => row.id);
      const { error: itemsError } = await supabaseAdmin
        .from("order_items")
        .delete()
        .in("order_id", orderIds);
      if (itemsError) {
        throw new Error(itemsError.message || "Não foi possível remover os artigos das encomendas do cliente.");
      }

      const { error: ordersDeleteError } = await supabaseAdmin
        .from("orders")
        .delete()
        .eq("company_id", input.id);
      if (ordersDeleteError) {
        throw new Error(ordersDeleteError.message || "Não foi possível remover as encomendas do cliente.");
      }
    }

    if (visitCount > 0) {
      const { error: visitsDeleteError } = await supabaseAdmin
        .from("route_visits")
        .delete()
        .eq("company_id", input.id);
      if (visitsDeleteError) {
        throw new Error(visitsDeleteError.message || "Não foi possível remover as paragens de rota do cliente.");
      }
    }
  }

  const { error: deleteError } = await supabaseAdmin
    .from("companies")
    .delete()
    .eq("id", input.id);

  if (deleteError) {
    throw new Error(deleteError.message || "Não foi possível eliminar o cliente.");
  }

  return { mode: "server", deleted: true, orderCount, visitCount };
}
