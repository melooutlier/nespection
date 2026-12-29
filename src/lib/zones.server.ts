import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Tables } from "@/integrations/supabase/types";

export type ManageZoneInput =
  | { action: "create"; area: string; name: string }
  | { action: "update"; id: string; area: string; name: string }
  | { action: "toggle"; id: string; active: boolean }
  | { action: "delete"; id: string };

export type ManageZoneResult =
  | { mode: "client" }
  | { mode: "server"; zone?: Tables<"zones"> | null };

async function requireAdminOnServer(userId: string) {
  const { data: roleRows, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin");

  if (error || !roleRows?.length) {
    throw new Error("Apenas administradores podem gerir zonas.");
  }
}

function mapZoneError(error: { code?: string; message?: string }): Error {
  if (
    error.code === "23505" ||
    error.message?.includes("zones_area_name_unique") ||
    error.message?.toLowerCase().includes("duplicate key")
  ) {
    return new Error("Já existe uma subzona com este nome nesta zona principal.");
  }
  return new Error(error.message || "Não foi possível guardar a zona.");
}

export async function manageZoneOnServer(
  userId: string,
  input: ManageZoneInput,
): Promise<ManageZoneResult> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return { mode: "client" };
  }

  await requireAdminOnServer(userId);

  if (input.action === "create") {
    const area = input.area.trim();
    const name = input.name.trim();
    if (!area || !name) {
      throw new Error("Indique a zona principal e o nome da subzona.");
    }

    const { data, error } = await supabaseAdmin
      .from("zones")
      .insert({ area, name })
      .select("*")
      .single();

    if (error) throw mapZoneError(error);
    return { mode: "server", zone: data };
  }

  if (input.action === "update") {
    const area = input.area.trim();
    const name = input.name.trim();
    if (!area || !name) {
      throw new Error("Indique a zona principal e o nome da subzona.");
    }

    const { data, error } = await supabaseAdmin
      .from("zones")
      .update({ area, name })
      .eq("id", input.id)
      .select("*")
      .single();

    if (error) throw mapZoneError(error);
    return { mode: "server", zone: data };
  }

  if (input.action === "toggle") {
    const { data, error } = await supabaseAdmin
      .from("zones")
      .update({ active: input.active })
      .eq("id", input.id)
      .select("*")
      .single();

    if (error) throw mapZoneError(error);
    return { mode: "server", zone: data };
  }

  const { error: unlinkError } = await supabaseAdmin
    .from("companies")
    .update({ zone_id: null })
    .eq("zone_id", input.id);
  if (unlinkError) {
    throw new Error(unlinkError.message || "Não foi possível desvincular os clientes desta subzona.");
  }

  const { error } = await supabaseAdmin.from("zones").delete().eq("id", input.id);
  if (error) throw mapZoneError(error);
  return { mode: "server", zone: null };
}
