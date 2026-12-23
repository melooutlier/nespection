import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_OPERATIONAL_ROLES = new Set(["vendedor", "armazem_responsavel"]);

function normalizeOperationalRole(value: unknown, isAdmin: boolean): string {
  if (isAdmin || value === "admin") return "admin";
  if (
    value === "armazem_responsavel" ||
    value === "armazem_pessoal" ||
    value === "entrega" ||
    value === "armazenista"
  ) {
    return "armazem_responsavel";
  }
  if (typeof value === "string" && ALLOWED_OPERATIONAL_ROLES.has(value)) {
    return value;
  }
  return "vendedor";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Método não permitido." }, { status: 405, headers: corsHeaders });

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return Response.json({ error: "Não autorizado." }, { status: 401, headers: corsHeaders });

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = authorization.slice(7);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return Response.json({ error: "Não autorizado." }, { status: 401, headers: corsHeaders });

    const { data: adminRole } = await admin.from("user_roles").select("id").eq("user_id", authData.user.id).eq("role", "admin").maybeSingle();
    if (!adminRole) return Response.json({ error: "Apenas administradores podem gerir contas." }, { status: 403, headers: corsHeaders });

    const body = await req.json();
    const action = String(body.action ?? "");
    if (action === "list") {
      const [{ data: profiles, error: profilesError }, { data: roleRows, error: rolesError }, { data: authUsers, error: usersError }] = await Promise.all([
        admin.from("user_profiles").select("user_id, username, created_at").order("username"),
        admin.from("user_roles").select("user_id, role"),
        admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ]);
      if (profilesError || rolesError || usersError) {
        return Response.json({ error: profilesError?.message ?? rolesError?.message ?? usersError?.message ?? "Não foi possível listar as contas." }, { status: 400, headers: corsHeaders });
      }
      const rolesByUser = new Map<string, string[]>();
      for (const row of roleRows ?? []) {
        const current = rolesByUser.get(row.user_id) ?? [];
        current.push(row.role);
        rolesByUser.set(row.user_id, current);
      }
      const authById = new Map((authUsers?.users ?? []).map((user) => [user.id, user]));
      const users = (profiles ?? []).map((profile) => {
        const authUser = authById.get(profile.user_id);
        const isAdminUser = (rolesByUser.get(profile.user_id) ?? []).includes("admin");
        return {
          id: profile.user_id,
          username: profile.username,
          createdAt: profile.created_at,
          isAdmin: isAdminUser,
          operationalRole: normalizeOperationalRole(
            authUser?.app_metadata?.operational_role,
            isAdminUser,
          ),
          active: !authUser?.banned_until || new Date(authUser.banned_until) <= new Date(),
        };
      });
      return Response.json({ users }, { headers: corsHeaders });
    }

    if (action === "create") {
      const username = String(body.username ?? "");
      const password = String(body.password ?? "");
      const isAdmin = body.isAdmin === true;
      const operationalRole = normalizeOperationalRole(body.operationalRole, isAdmin);
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/.test(username)) return Response.json({ error: "O nome de utilizador deve ter 3 a 40 caracteres e usar apenas letras, números, ponto, hífen ou underscore." }, { status: 400, headers: corsHeaders });
      if (password.length < 8) return Response.json({ error: "A palavra-passe inicial deve ter pelo menos 8 caracteres." }, { status: 400, headers: corsHeaders });

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: `${crypto.randomUUID()}@users.maxi.local`,
        password,
        email_confirm: true,
        user_metadata: { username, display_name: username },
        app_metadata: { operational_role: operationalRole },
      });
      if (createError || !created.user) return Response.json({ error: createError?.message ?? "Não foi possível criar a conta." }, { status: 400, headers: corsHeaders });

      const { error: profileError } = await admin.from("user_profiles").insert({ user_id: created.user.id, username });
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        return Response.json({ error: profileError.message }, { status: 400, headers: corsHeaders });
      }
      const roles = [{ user_id: created.user.id, role: "staff" }];
      if (isAdmin) roles.push({ user_id: created.user.id, role: "admin" });
      const { error: roleError } = await admin.from("user_roles").insert(roles);
      if (roleError) {
        await admin.auth.admin.deleteUser(created.user.id);
        return Response.json({ error: roleError.message }, { status: 400, headers: corsHeaders });
      }
      return Response.json({ user: { id: created.user.id, username, isAdmin, operationalRole, active: true } }, { headers: corsHeaders });
    }

    if (action === "delete") {
      const userId = String(body.userId ?? "");
      if (!userId) return Response.json({ error: "Conta inválida." }, { status: 400, headers: corsHeaders });
      if (userId === authData.user.id) return Response.json({ error: "Não pode eliminar a sua própria conta." }, { status: 400, headers: corsHeaders });

      const { data: targetAdminRole } = await admin.from("user_roles").select("id").eq("user_id", userId).eq("role", "admin").maybeSingle();
      if (targetAdminRole) {
        const { count, error: countError } = await admin.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "admin");
        if (countError) return Response.json({ error: countError.message }, { status: 400, headers: corsHeaders });
        if ((count ?? 0) <= 1) return Response.json({ error: "O sistema precisa de pelo menos um administrador." }, { status: 400, headers: corsHeaders });
      }

      const { data: targetUser, error: targetError } = await admin.auth.admin.getUserById(userId);
      if (targetError || !targetUser.user) return Response.json({ error: "Conta não encontrada." }, { status: 404, headers: corsHeaders });
      const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
      if (deleteError) return Response.json({ error: deleteError.message }, { status: 400, headers: corsHeaders });
      return Response.json({ success: true }, { headers: corsHeaders });
    }
    if (action === "update") {
      const userId = String(body.userId ?? "");
      const username = String(body.username ?? "");
      const isAdmin = body.isAdmin === true;
      const active = body.active !== false;
      if (!userId || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$/.test(username)) return Response.json({ error: "Dados da conta inválidos." }, { status: 400, headers: corsHeaders });
      if (userId === authData.user.id && (!isAdmin || !active)) return Response.json({ error: "Não pode retirar as próprias permissões administrativas nem desactivar a sua conta." }, { status: 400, headers: corsHeaders });

      const { data: targetRole } = await admin.from("user_roles").select("id").eq("user_id", userId).eq("role", "admin").maybeSingle();
      if (targetRole && !active) return Response.json({ error: "Retire primeiro as permissões administrativas antes de desactivar esta conta." }, { status: 400, headers: corsHeaders });
      if (targetRole && !isAdmin) {
        const { count } = await admin.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "admin");
        if ((count ?? 0) <= 1) return Response.json({ error: "O sistema precisa de pelo menos um administrador." }, { status: 400, headers: corsHeaders });
      }

      const { error: profileError } = await admin.from("user_profiles").update({ username }).eq("user_id", userId);
      if (profileError) return Response.json({ error: profileError.message }, { status: 400, headers: corsHeaders });

      const { data: existingUser, error: getUserError } = await admin.auth.admin.getUserById(userId);
      if (getUserError || !existingUser.user) return Response.json({ error: "Conta não encontrada." }, { status: 404, headers: corsHeaders });
      const operationalRole = normalizeOperationalRole(
        body.operationalRole ?? existingUser.user.app_metadata?.operational_role,
        isAdmin,
      );
      const { error: metadataError } = await admin.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...existingUser.user.user_metadata,
          username,
          display_name: username,
        },
        app_metadata: {
          ...existingUser.user.app_metadata,
          operational_role: operationalRole,
        },
        ban_duration: active ? "none" : "876000h",
      });
      if (metadataError) return Response.json({ error: metadataError.message }, { status: 400, headers: corsHeaders });

      if (isAdmin && !targetRole) {
        const { error } = await admin.from("user_roles").insert({ user_id: userId, role: "admin" });
        if (error) return Response.json({ error: error.message }, { status: 400, headers: corsHeaders });
      } else if (!isAdmin && targetRole) {
        const { error } = await admin.from("user_roles").delete().eq("user_id", userId).eq("role", "admin");
        if (error) return Response.json({ error: error.message }, { status: 400, headers: corsHeaders });
      }
      return Response.json({ user: { id: userId, username, isAdmin, operationalRole, active } }, { headers: corsHeaders });
    }

    return Response.json({ error: "Acção inválida." }, { status: 400, headers: corsHeaders });
  } catch {
    return Response.json({ error: "Não foi possível gerir a conta." }, { status: 500, headers: corsHeaders });
  }
});
