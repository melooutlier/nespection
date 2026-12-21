import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { toRouteStopStatus } from "./domain-architecture";

export interface SaveRouteStopsOrderInput {
  routeId: string;
  orderedVisitIds: string[];
}

export type SaveRouteStopsOrderResult =
  | { mode: "client" }
  | { mode: "server"; routeId: string };

async function requireAdminOnServer(userId: string) {
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin");

  if (error || !roleRows?.length) {
    throw new Error("Apenas administradores podem reordenar paragens da rota.");
  }
}

export async function saveRouteStopsOrderOnServer(
  userId: string,
  input: SaveRouteStopsOrderInput,
): Promise<SaveRouteStopsOrderResult> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return { mode: "client" };
  }

  await requireAdminOnServer(userId);

  const uniqueIds = Array.from(new Set(input.orderedVisitIds.map((id) => id.trim()).filter(Boolean)));
  if (!uniqueIds.length) {
    throw new Error("A rota tem de ter pelo menos uma paragem.");
  }

  const { data: existingVisits, error: fetchError } = await supabaseAdmin
    .from("route_visits")
    .select("id, position, status, notes")
    .eq("route_id", input.routeId)
    .order("position", { ascending: true });

  if (fetchError) {
    throw new Error(fetchError.message || "Não foi possível carregar as paragens da rota.");
  }

  const rows = existingVisits ?? [];
  if (rows.length !== uniqueIds.length) {
    throw new Error("A lista de paragens está desactualizada. Actualize a página e tente novamente.");
  }

  const rowMap = new Map(rows.map((row) => [row.id, row]));
  for (const id of uniqueIds) {
    if (!rowMap.has(id)) {
      throw new Error("Paragem inválida para esta rota.");
    }
  }

  // Completed stops are immutable in order to preserve audit history.
  for (let index = 0; index < rows.length; index += 1) {
    const original = rows[index];
    if (!original) continue;
    if (toRouteStopStatus(original.status, original.notes) === "concluida") {
      if (uniqueIds[index] !== original.id) {
        throw new Error("Não é possível alterar a posição de uma paragem já concluída.");
      }
    }
  }

  const now = new Date().toISOString();
  for (let index = 0; index < uniqueIds.length; index += 1) {
    const visitId = uniqueIds[index];
    if (!visitId) continue;
    const current = rowMap.get(visitId);
    if (!current || current.position === index) continue;

    const { error: updateError } = await supabaseAdmin
      .from("route_visits")
      .update({ position: index, updated_at: now })
      .eq("id", visitId)
      .eq("route_id", input.routeId);

    if (updateError) {
      throw new Error(updateError.message || "Não foi possível guardar a nova ordem das paragens.");
    }
  }

  return { mode: "server", routeId: input.routeId };
}
