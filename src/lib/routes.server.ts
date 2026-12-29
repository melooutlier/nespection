import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Tables } from "@/integrations/supabase/types";
import { toRouteStopStatus } from "./domain-architecture";
import { canBeAssignedToRoute, normalizeOperationalRole } from "./operations-platform";

export interface SaveRouteStopsOrderInput {
  routeId: string;
  orderedVisitIds: string[];
}

export type SaveRouteStopsOrderResult =
  | { mode: "client" }
  | { mode: "server"; routeId: string };

export interface CreateRouteInput {
  routeDate: string;
  assignedUserId: string;
  name?: string | null | undefined;
  companyIds: string[];
  replaceExisting?: boolean | undefined;
}

export type CreateRouteResult =
  | { mode: "client" }
  | { mode: "server"; route: Tables<"daily_routes">; updated: boolean };

function mapRouteError(error: { code?: string; message?: string }, fallback: string): Error {
  const code = error.code ?? "";
  const msg = error.message ?? "";
  if (code === "23505" || msg.includes("daily_routes_date_unique")) {
    return new Error(
      "Já existe uma rota atribuída para esta data. Escolha outra data ou actualize a rota existente.",
    );
  }
  if (msg.includes("route_visits_route_company_unique")) {
    return new Error("A rota contém clientes duplicados. Remova duplicados e tente novamente.");
  }
  if (code === "23503") {
    return new Error("Responsável ou cliente inválido para esta rota.");
  }
  return new Error(msg || fallback);
}

async function requireAdminOnServer(userId: string) {
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin");

  if (error || !roleRows?.length) {
    throw new Error("Apenas administradores podem gerir rotas.");
  }
}

export async function createOrUpdateRouteOnServer(
  userId: string,
  input: CreateRouteInput,
): Promise<CreateRouteResult> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return { mode: "client" };
  }

  await requireAdminOnServer(userId);

  const routeDate = input.routeDate.trim();
  const assignedUserId = input.assignedUserId.trim();
  const uniqueCompanyIds = Array.from(
    new Set(input.companyIds.map((id) => id.trim()).filter(Boolean)),
  );
  const routeNotes = input.name?.trim() || null;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(routeDate)) {
    throw new Error("Data da rota inválida.");
  }
  if (!assignedUserId) {
    throw new Error("Escolha o vendedor responsável pela rota.");
  }
  if (!uniqueCompanyIds.length) {
    throw new Error("Seleccione pelo menos um cliente para a rota.");
  }

  const [{ data: targetAdmin }, { data: targetAuth, error: targetAuthError }] =
    await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", assignedUserId)
        .eq("role", "admin")
        .maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(assignedUserId),
    ]);

  if (targetAuthError || !targetAuth?.user) {
    throw new Error("O responsável seleccionado não existe ou não está disponível.");
  }
  if (targetAdmin) {
    throw new Error("As rotas de visitas só podem ser atribuídas a utilizadores com o perfil Vendedor.");
  }
  const assignedRole = normalizeOperationalRole(
    targetAuth.user.app_metadata?.["operational_role"],
    false,
  );
  if (!canBeAssignedToRoute(assignedRole)) {
    throw new Error("Apenas utilizadores com o perfil Vendedor podem ser responsáveis pelas rotas e visitas.");
  }

  const { data: existingRoute, error: lookupError } = await supabaseAdmin
    .from("daily_routes")
    .select("*")
    .eq("route_date", routeDate)
    .maybeSingle();

  if (lookupError) {
    throw mapRouteError(lookupError, "Não foi possível verificar rotas existentes para esta data.");
  }

  const now = new Date().toISOString();

  if (!existingRoute) {
    const { data: createdRoute, error: createError } = await supabaseAdmin
      .from("daily_routes")
      .insert({
        route_date: routeDate,
        assigned_user_id: assignedUserId,
        created_by: userId,
        notes: routeNotes,
      })
      .select("*")
      .single();

    if (createError || !createdRoute) {
      throw mapRouteError(createError ?? {}, "Não foi possível criar a rota.");
    }

    const { error: visitsError } = await supabaseAdmin.from("route_visits").insert(
      uniqueCompanyIds.map((companyId, index) => ({
        route_id: createdRoute.id,
        company_id: companyId,
        position: index,
      })),
    );

    if (visitsError) {
      // Roll back orphaned daily_routes row so the date stays usable.
      await supabaseAdmin.from("daily_routes").delete().eq("id", createdRoute.id);
      throw mapRouteError(visitsError, "Não foi possível adicionar as paragens à rota.");
    }

    return { mode: "server", route: createdRoute, updated: false };
  }

  if (!input.replaceExisting) {
    throw new Error(
      `Já existe uma rota atribuída para ${routeDate}. Actualize a rota existente ou escolha outra data.`,
    );
  }

  const { data: updatedRoute, error: updateRouteError } = await supabaseAdmin
    .from("daily_routes")
    .update({
      assigned_user_id: assignedUserId,
      notes: routeNotes ?? existingRoute.notes,
      updated_at: now,
    })
    .eq("id", existingRoute.id)
    .select("*")
    .single();

  if (updateRouteError || !updatedRoute) {
    throw mapRouteError(updateRouteError ?? {}, "Não foi possível actualizar a rota existente.");
  }

  const { data: existingVisits, error: visitsLookupError } = await supabaseAdmin
    .from("route_visits")
    .select("id, company_id, position, status, notes")
    .eq("route_id", existingRoute.id)
    .order("position", { ascending: true });

  if (visitsLookupError) {
    throw mapRouteError(visitsLookupError, "Não foi possível carregar as paragens existentes.");
  }

  const existingList = existingVisits ?? [];
  const existingByCompany = new Map(existingList.map((row) => [row.company_id, row]));

  // Keep all already-closed stops intact so visit and report history is never lost.
  const isClosedStop = (status: string, notes: string | null) => {
    const state = toRouteStopStatus(status, notes);
    return state === "concluida" || state === "ignorada" || state === "reagendada";
  };
  const lockedCompanyIds = existingList
    .filter((row) => isClosedStop(row.status, row.notes))
    .map((row) => row.company_id);

  const mergedCompanyIds = [
    ...lockedCompanyIds,
    ...uniqueCompanyIds.filter((id) => !lockedCompanyIds.includes(id)),
  ];
  const mergedSet = new Set(mergedCompanyIds);

  const removableVisitIds = existingList
    .filter(
      (row) =>
        !mergedSet.has(row.company_id) &&
        !isClosedStop(row.status, row.notes),
    )
    .map((row) => row.id);

  for (const visitId of removableVisitIds) {
    const { error: deleteError } = await supabaseAdmin
      .from("route_visits")
      .delete()
      .eq("id", visitId)
      .eq("route_id", existingRoute.id);
    if (deleteError) {
      throw mapRouteError(deleteError, "Não foi possível remover paragens antigas da rota.");
    }
  }

  for (let index = 0; index < mergedCompanyIds.length; index += 1) {
    const companyId = mergedCompanyIds[index];
    if (!companyId) continue;
    const current = existingByCompany.get(companyId);
    if (current) {
      if (current.position !== index) {
        const { error: posError } = await supabaseAdmin
          .from("route_visits")
          .update({ position: index, updated_at: now })
          .eq("id", current.id)
          .eq("route_id", existingRoute.id);
        if (posError) {
          throw mapRouteError(posError, "Não foi possível actualizar a ordem das paragens.");
        }
      }
    } else {
      const { error: insertStopError } = await supabaseAdmin.from("route_visits").insert({
        route_id: existingRoute.id,
        company_id: companyId,
        position: index,
      });
      if (insertStopError) {
        throw mapRouteError(insertStopError, "Não foi possível adicionar novas paragens à rota.");
      }
    }
  }

  return { mode: "server", route: updatedRoute, updated: true };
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
    throw mapRouteError(fetchError, "Não foi possível carregar as paragens da rota.");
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
      throw mapRouteError(updateError, "Não foi possível guardar a nova ordem das paragens.");
    }
  }

  return { mode: "server", routeId: input.routeId };
}

export interface RescheduleVisitInput {
  sourceVisitId: string;
  targetDate: string;
  assignedUserId: string;
}

export type RescheduleVisitResult =
  | { mode: "client" }
  | {
      mode: "server";
      route: Tables<"daily_routes">;
      visit: Tables<"route_visits"> | null;
      alreadyScheduled: boolean;
    };

export async function rescheduleVisitOnServer(
  userId: string,
  input: RescheduleVisitInput,
): Promise<RescheduleVisitResult> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return { mode: "client" };
  }

  await requireAdminOnServer(userId);

  const targetDate = input.targetDate.trim();
  const assignedUserId = input.assignedUserId.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    throw new Error("Seleccione uma data válida para o reagendamento.");
  }
  if (!assignedUserId) {
    throw new Error("Escolha o vendedor responsável pela nova data.");
  }

  const { data: sourceVisit, error: sourceError } = await supabaseAdmin
    .from("route_visits")
    .select("*")
    .eq("id", input.sourceVisitId)
    .maybeSingle();

  if (sourceError || !sourceVisit) {
    throw new Error("Visita original não encontrada.");
  }

  const now = new Date().toISOString();
  const { data: existingRoute, error: routeLookupError } = await supabaseAdmin
    .from("daily_routes")
    .select("*")
    .eq("route_date", targetDate)
    .maybeSingle();

  if (routeLookupError) {
    throw mapRouteError(routeLookupError, "Não foi possível verificar a rota da nova data.");
  }

  let targetRoute = existingRoute;
  let createdNewRoute = false;

  if (!targetRoute) {
    const { data: insertedRoute, error: insertRouteError } = await supabaseAdmin
      .from("daily_routes")
      .insert({
        route_date: targetDate,
        assigned_user_id: assignedUserId,
        created_by: userId,
        notes: null,
      })
      .select("*")
      .single();

    if (insertRouteError || !insertedRoute) {
      throw mapRouteError(insertRouteError ?? {}, "Não foi possível criar a rota para a nova data.");
    }
    targetRoute = insertedRoute;
    createdNewRoute = true;
  }

  const { data: targetVisits, error: targetVisitsError } = await supabaseAdmin
    .from("route_visits")
    .select("*")
    .eq("route_id", targetRoute.id)
    .order("position", { ascending: true });

  if (targetVisitsError) {
    if (createdNewRoute) {
      await supabaseAdmin.from("daily_routes").delete().eq("id", targetRoute.id);
    }
    throw mapRouteError(targetVisitsError, "Não foi possível consultar as paragens da nova data.");
  }

  const existingStop = (targetVisits ?? []).find(
    (stop) => stop.company_id === sourceVisit.company_id,
  );

  let scheduledVisit: Tables<"route_visits"> | null = existingStop ?? null;
  let alreadyScheduled = Boolean(existingStop);

  if (!existingStop) {
    const nextPosition = (targetVisits ?? []).length
      ? Math.max(...(targetVisits ?? []).map((stop) => stop.position)) + 1
      : 0;

    const { data: insertedVisit, error: insertVisitError } = await supabaseAdmin
      .from("route_visits")
      .insert({
        route_id: targetRoute.id,
        company_id: sourceVisit.company_id,
        position: nextPosition,
        status: "planned",
        notes: `Reagendada da visita anterior.`,
      })
      .select("*")
      .single();

    if (insertVisitError || !insertedVisit) {
      if (createdNewRoute) {
        await supabaseAdmin.from("daily_routes").delete().eq("id", targetRoute.id);
      }
      throw mapRouteError(
        insertVisitError ?? {},
        "Não foi possível adicionar o cliente à rota da nova data.",
      );
    }
    scheduledVisit = insertedVisit;
    alreadyScheduled = false;
  }

  // Record a clear trace on the original closed visit without altering its outcome tag.
  const currentNote = sourceVisit.notes ?? "";
  const rescheduleMarker = `Reagendada para ${targetDate}`;
  const updatedSourceNote = currentNote.includes(rescheduleMarker)
    ? currentNote
    : currentNote.trim()
      ? `${currentNote.trim()}\n[${rescheduleMarker}]`
      : `[desfecho:reagendar] [${rescheduleMarker}]`;

  await supabaseAdmin
    .from("route_visits")
    .update({ notes: updatedSourceNote, updated_at: now })
    .eq("id", sourceVisit.id);

  return {
    mode: "server",
    route: targetRoute,
    visit: scheduledVisit,
    alreadyScheduled,
  };
}
