import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Tables } from "@/integrations/supabase/types";
import {
  canAdvanceFromInvoicedToReceived,
  canRoleAdvanceToStage,
  canRoleEditOrderContent,
  canRoleRejectOrder,
  canRoleSendToWarehouse,
  canUserViewOrderByRole,
  deliveryConditionLabel,
  encodeOrderMetaNote,
  exceptionTypeLabel,
  formatInvoiceNumber,
  getPermissionsForRole,
  getStageDef,
  isDuplicateInvoiceNumber,
  isValidNonAdminOperationalRole,
  normalizeOperationalRole,
  parseOrderMetaNote,
  resolveOrderStage,
  validateDeliveryConfirmation,
  type AppPermission,
  type DeliveryCondition,
  type OperationalRole,
  type OrderExceptionType,
  type OrderMeta,
  type OrderStageId,
} from "./operations-platform";

export type ServerActionMode<T> =
  | { mode: "client"; reason?: "missing_credentials" | "missing_table" }
  | ({ mode: "server" } & T);

export function isMissingProductStockTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
  const code = typeof record.code === "string" ? record.code : "";
  const message = typeof record.message === "string" ? record.message : "";
  const details = typeof record.details === "string" ? record.details : "";
  const hint = typeof record.hint === "string" ? record.hint : "";
  const text = `${message} ${details} ${hint}`.toLowerCase();
  if (code === "PGRST205" || code === "42P01") {
    return text.includes("product_stock") || text.trim() === "";
  }
  return (
    text.includes("product_stock") &&
    (text.includes("schema cache") ||
      text.includes("does not exist") ||
      text.includes("could not find the table"))
  );
}

function hasServerCredentials(): boolean {
  return Boolean(process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]);
}

export interface ServerCallerIdentity {
  userId: string;
  username: string;
  isAdmin: boolean;
  operationalRole: OperationalRole;
  permissions: readonly AppPermission[];
}

export async function resolveUserOperationalRoleOnServer(
  userId: string,
): Promise<ServerCallerIdentity> {
  const [{ data: roleRows, error: roleError }, { data: profile }, { data: authUser }] =
    await Promise.all([
      supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .in("role", ["staff", "admin"]),
      supabaseAdmin
        .from("user_profiles")
        .select("username")
        .eq("user_id", userId)
        .maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(userId),
    ]);

  if (roleError || !roleRows?.length) {
    throw new Error("Sem permissão para aceder às operações do sistema.");
  }

  const isAdmin = roleRows.some((row) => row.role === "admin");
  const rawMetaRole = authUser?.user?.app_metadata?.["operational_role"];
  const operationalRole: OperationalRole = normalizeOperationalRole(rawMetaRole, isAdmin);

  const username =
    profile?.username ??
    (typeof authUser?.user?.user_metadata?.["username"] === "string"
      ? authUser.user.user_metadata["username"]
      : "Utilizador");

  return {
    userId,
    username,
    isAdmin,
    operationalRole,
    permissions: getPermissionsForRole(operationalRole),
  };
}

export async function getMyPermissionsOnServer(
  userId: string,
): Promise<ServerActionMode<{ identity: ServerCallerIdentity }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const identity = await resolveUserOperationalRoleOnServer(userId);
  return { mode: "server", identity };
}

export async function listOperationalRolesOnServer(
  userId: string,
): Promise<ServerActionMode<{ roleMap: Record<string, OperationalRole> }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (!caller.isAdmin) {
    throw new Error("Apenas administradores podem consultar todos os perfis e permissões.");
  }

  const [{ data: roleRows, error: rolesError }, { data: authList, error: usersError }] =
    await Promise.all([
      supabaseAdmin.from("user_roles").select("user_id, role"),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

  if (rolesError || usersError) {
    throw new Error(
      rolesError?.message ?? usersError?.message ?? "Não foi possível carregar os perfis.",
    );
  }

  const adminIds = new Set(
    (roleRows ?? []).filter((r) => r.role === "admin").map((r) => r.user_id),
  );
  const roleMap: Record<string, OperationalRole> = {};
  for (const user of authList?.users ?? []) {
    if (adminIds.has(user.id)) {
      roleMap[user.id] = "admin";
      continue;
    }
    const metaRole = user.app_metadata?.["operational_role"];
    roleMap[user.id] = normalizeOperationalRole(metaRole, false);
  }

  return { mode: "server", roleMap };
}

export async function setUserOperationalRoleOnServer(
  userId: string,
  input: { targetUserId: string; operationalRole: OperationalRole },
): Promise<ServerActionMode<{ targetUserId: string; operationalRole: OperationalRole }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (!caller.isAdmin) {
    throw new Error("Apenas administradores podem alterar permissões de utilizadores.");
  }
  if (!isValidNonAdminOperationalRole(input.operationalRole)) {
    throw new Error("Perfil operacional inválido.");
  }
  if (input.targetUserId === userId) {
    throw new Error("Não pode alterar o perfil operacional da sua própria conta administradora.");
  }

  const [{ data: targetAdmin }, { data: existingAuth, error: lookupError }] = await Promise.all([
    supabaseAdmin
      .from("user_roles")
      .select("id")
      .eq("user_id", input.targetUserId)
      .eq("role", "admin")
      .maybeSingle(),
    supabaseAdmin.auth.admin.getUserById(input.targetUserId),
  ]);

  if (lookupError || !existingAuth?.user) {
    throw new Error("Utilizador não encontrado.");
  }
  if (targetAdmin) {
    throw new Error("Retire primeiro as permissões administrativas para alterar o setor.");
  }

  const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(
    input.targetUserId,
    {
      app_metadata: {
        ...existingAuth.user.app_metadata,
        operational_role: input.operationalRole,
      },
    },
  );
  if (updateError) {
    throw new Error(updateError.message || "Não foi possível guardar o perfil do utilizador.");
  }

  return {
    mode: "server",
    targetUserId: input.targetUserId,
    operationalRole: input.operationalRole,
  };
}

export async function listProductStockOnServer(
  userId: string,
): Promise<ServerActionMode<{ stock: Tables<"product_stock">[] }>> {
  if (!hasServerCredentials()) return { mode: "client", reason: "missing_credentials" };
  await resolveUserOperationalRoleOnServer(userId);
  const productResult = await supabaseAdmin.from("products").select("id");
  const stockResult = await supabaseAdmin
    .from("product_stock")
    .select("*")
    .order("updated_at", { ascending: false });
  if (stockResult.error && isMissingProductStockTableError(stockResult.error)) {
    return { mode: "client", reason: "missing_table" };
  }
  if (productResult.error || stockResult.error) {
    throw new Error(
      productResult.error?.message ||
        stockResult.error?.message ||
        "Não foi possível carregar o stock partilhado.",
    );
  }
  const stockByProduct = new Map((stockResult.data ?? []).map((row) => [row.product_id, row]));
  const stock = (productResult.data ?? []).map(
    (product) =>
      stockByProduct.get(product.id) ?? {
        product_id: product.id,
        quantity: 0,
        low_threshold: 10,
        updated_at: "",
        updated_by: null,
      },
  );
  return { mode: "server", stock };
}

export async function saveProductStockOnServer(
  userId: string,
  records: Array<{ productId: string; quantity: number; lowThreshold: number }>,
): Promise<ServerActionMode<{ stock: Tables<"product_stock">[] }>> {
  if (!hasServerCredentials()) return { mode: "client", reason: "missing_credentials" };
  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (!caller.isAdmin && caller.operationalRole !== "armazem_responsavel") {
    throw new Error("Apenas o Administrador ou o responsável do Armazém pode actualizar o stock.");
  }
  const now = new Date().toISOString();
  const rows = records.map((record) => ({
    product_id: record.productId,
    quantity: record.quantity,
    low_threshold: record.lowThreshold,
    updated_at: now,
    updated_by: userId,
  }));
  const { data, error } = await supabaseAdmin
    .from("product_stock")
    .upsert(rows, { onConflict: "product_id" })
    .select("*");
  if (error) {
    if (isMissingProductStockTableError(error)) {
      return { mode: "client", reason: "missing_table" };
    }
    throw new Error(error.message || "Não foi possível guardar o stock.");
  }
  return { mode: "server", stock: data ?? [] };
}

export async function listOperationalOrdersOnServer(
  userId: string,
): Promise<
  ServerActionMode<{
    orders: Tables<"orders">[];
    orderItems: Tables<"order_items">[];
  }>
> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }

  const caller = await resolveUserOperationalRoleOnServer(userId);
  const { data: allOrders, error: ordersError } = await supabaseAdmin
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (ordersError) {
    throw new Error(ordersError.message || "Não foi possível carregar as encomendas.");
  }

  const visibleOrders = (allOrders ?? []).filter((order) =>
    canUserViewOrderByRole({
      role: caller.operationalRole,
      userId: caller.userId,
      order,
    }),
  );
  const visibleOrderIds = visibleOrders.map((order) => order.id);

  if (!visibleOrderIds.length) {
    return { mode: "server", orders: [], orderItems: [] };
  }

  const { data: visibleItems, error: itemsError } = await supabaseAdmin
    .from("order_items")
    .select("*")
    .in("order_id", visibleOrderIds)
    .order("created_at");

  if (itemsError) {
    throw new Error(itemsError.message || "Não foi possível carregar os artigos das encomendas.");
  }

  return {
    mode: "server",
    orders: visibleOrders,
    orderItems: visibleItems ?? [],
  };
}

async function fetchOrderOrThrow(orderId: string): Promise<Tables<"orders">> {
  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (error || !data) {
    throw new Error("Encomenda não encontrada.");
  }
  return data;
}

export async function advanceOrderStageOnServer(
  userId: string,
  input: {
    orderId: string;
    nextStage: OrderStageId;
    note?: string | undefined;
    expectedDeliveryDate?: string | undefined;
    invoiceNumber?: string | undefined;
    assignedDeliveryUserId?: string | undefined;
    assignedDeliveryUserName?: string | undefined;
  },
): Promise<ServerActionMode<{ order: Tables<"orders">; invoiceNumber?: string | undefined }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (!canRoleAdvanceToStage(caller.operationalRole, input.nextStage)) {
    throw new Error("O seu perfil não tem permissão para executar esta etapa.");
  }

  const order = await fetchOrderOrThrow(input.orderId);
  if (
    !canUserViewOrderByRole({
      role: caller.operationalRole,
      userId: caller.userId,
      order,
    })
  ) {
    throw new Error("Sem permissão para aceder a esta encomenda.");
  }

  const currentStage = resolveOrderStage(order.status, order.notes);
  const currentDef = getStageDef(currentStage);
  const nextDef = getStageDef(input.nextStage);
  if (nextDef.step !== currentDef.step + 1 && !caller.isAdmin) {
    throw new Error("Transição de estado inválida para a etapa actual da encomenda.");
  }

  const { meta, visibleNote } = parseOrderMetaNote(order.notes);
  if (input.nextStage === "recebido_armazem" && !canAdvanceFromInvoicedToReceived(meta)) {
    throw new Error(
      "A encomenda precisa primeiro de ser enviada explicitamente para o Armazém pelo Administrador.",
    );
  }

  let invoiceNumber = meta.invoiceNumber;
  if (input.nextStage === "faturado") {
    const { data: allOrders, error: allOrdersErr } = await supabaseAdmin
      .from("orders")
      .select("id, notes, created_at")
      .order("created_at", { ascending: true });
    if (allOrdersErr) {
      throw new Error("Não foi possível validar a referência FT/GR.");
    }
    const seqIndex = (allOrders ?? []).findIndex((o) => o.id === order.id);
    const seqNum = seqIndex >= 0 ? seqIndex + 1 : 1;
    const candidateRef = (
      input.invoiceNumber?.trim() ||
      meta.invoiceNumber?.trim() ||
      formatInvoiceNumber(seqNum, order.created_at)
    ).trim();

    if (!candidateRef) {
      throw new Error("Indique a referência do documento FT/GR para faturar.");
    }
    if (isDuplicateInvoiceNumber(candidateRef, order.id, allOrders ?? [])) {
      throw new Error(`Já existe outra encomenda faturada com a referência ${candidateRef}.`);
    }
    invoiceNumber = candidateRef;
  }

  const nowIso = new Date().toISOString();
  const cleanNote = input.note?.trim() ?? "";
  const nextMeta: OrderMeta = {
    ...meta,
    stage: input.nextStage,
    ...(invoiceNumber ? { invoiceNumber } : {}),
    ...(input.expectedDeliveryDate && /^\d{4}-\d{2}-\d{2}$/.test(input.expectedDeliveryDate)
      ? { expectedDeliveryDate: input.expectedDeliveryDate }
      : {}),
    ...(input.assignedDeliveryUserId
      ? {
          assignedDeliveryUserId: input.assignedDeliveryUserId,
          assignedDeliveryUserName: input.assignedDeliveryUserName,
        }
      : {}),
    timeline: [
      ...(meta.timeline ?? []),
      {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        stage: input.nextStage,
        at: nowIso,
        actorName: caller.username,
        actorRole: caller.operationalRole,
        actionType: "transicao",
        ...(cleanNote ? { note: cleanNote } : {}),
      },
    ],
  };

  const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
  const { data: updated, error: updateError } = await supabaseAdmin
    .from("orders")
    .update({
      notes: encodedNotes,
      status: nextDef.dbStatus,
      updated_at: nowIso,
    })
    .eq("id", order.id)
    .eq("updated_at", order.updated_at)
    .select("*")
    .maybeSingle();

  if (updateError) {
    throw new Error(updateError.message || "Não foi possível actualizar o estado da encomenda.");
  }
  if (!updated) {
    throw new Error(
      "Esta encomenda foi actualizada por outro utilizador há instantes. Actualize o ecrã e tente novamente.",
    );
  }

  return { mode: "server", order: updated, invoiceNumber };
}

export async function rejectOrderOnServer(
  userId: string,
  input: { orderId: string; reason: string },
): Promise<ServerActionMode<{ order: Tables<"orders"> }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  const order = await fetchOrderOrThrow(input.orderId);
  const currentStage = resolveOrderStage(order.status, order.notes);
  if (!canRoleRejectOrder(caller.operationalRole, currentStage)) {
    throw new Error("Apenas o Administrador pode devolver encomendas em aprovação.");
  }
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new Error("Indique o motivo da devolução.");
  }

  const nowIso = new Date().toISOString();
  const { meta, visibleNote } = parseOrderMetaNote(order.notes);
  const nextMeta: OrderMeta = {
    ...meta,
    stage: "pendente_primavera",
    lastRejectionReason: cleanReason,
    exceptions: [
      ...(meta.exceptions ?? []),
      {
        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: "rejeicao",
        at: nowIso,
        actorName: caller.username,
        actorRole: caller.operationalRole,
        reason: cleanReason,
        stage: "pendente_aprovacao",
      },
    ],
    timeline: [
      ...(meta.timeline ?? []),
      {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        stage: "pendente_primavera",
        at: nowIso,
        actorName: caller.username,
        actorRole: caller.operationalRole,
        actionType: "rejeicao",
        note: `Devolvida pela direção: ${cleanReason}`,
      },
    ],
  };

  const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
  const { data: updated, error } = await supabaseAdmin
    .from("orders")
    .update({ notes: encodedNotes, status: "submitted", updated_at: nowIso })
    .eq("id", order.id)
    .select("*")
    .single();
  if (error || !updated) {
    throw new Error(error?.message ?? "Não foi possível devolver a encomenda.");
  }
  return { mode: "server", order: updated };
}

export async function sendOrderToWarehouseOnServer(
  userId: string,
  input: {
    orderId: string;
    assignedWarehouseUserId?: string | undefined;
    assignedWarehouseUserName?: string | undefined;
    note?: string | undefined;
  },
): Promise<ServerActionMode<{ order: Tables<"orders"> }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  const order = await fetchOrderOrThrow(input.orderId);
  const currentStage = resolveOrderStage(order.status, order.notes);
  const { meta, visibleNote } = parseOrderMetaNote(order.notes);
  if (!canRoleSendToWarehouse(caller.operationalRole, currentStage, meta)) {
    throw new Error(
      "Apenas o Administrador pode enviar para o armazém uma encomenda faturada ainda não enviada.",
    );
  }

  const nowIso = new Date().toISOString();
  const nextMeta: OrderMeta = {
    ...meta,
    stage: "faturado",
    sentToWarehouseAt: nowIso,
    sentToWarehouseBy: caller.username,
    ...(input.assignedWarehouseUserId
      ? {
          assignedWarehouseUserId: input.assignedWarehouseUserId,
          assignedWarehouseUserName: input.assignedWarehouseUserName,
        }
      : {}),
    timeline: [
      ...(meta.timeline ?? []),
      {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        stage: "faturado",
        at: nowIso,
        actorName: caller.username,
        actorRole: caller.operationalRole,
        actionType: "envio_armazem",
        note: [
          "Envio explícito para o armazém confirmado",
          input.assignedWarehouseUserName
            ? `Resp.: ${input.assignedWarehouseUserName}`
            : null,
          input.note?.trim() || null,
        ]
          .filter(Boolean)
          .join(" · "),
      },
    ],
  };

  const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
  const { data: updated, error } = await supabaseAdmin
    .from("orders")
    .update({ notes: encodedNotes, updated_at: nowIso })
    .eq("id", order.id)
    .select("*")
    .single();
  if (error || !updated) {
    throw new Error(error?.message ?? "Não foi possível enviar para o armazém.");
  }
  return { mode: "server", order: updated };
}

export async function confirmOrderDeliveryOnServer(
  userId: string,
  input: {
    orderId: string;
    receivedBy: string;
    confirmedAt: string;
    condition: DeliveryCondition;
    notes?: string | undefined;
  },
): Promise<ServerActionMode<{ order: Tables<"orders"> }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (!canRoleAdvanceToStage(caller.operationalRole, "concluido")) {
    throw new Error("O seu perfil não tem permissão para confirmar entregas.");
  }
  const check = validateDeliveryConfirmation(input);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const order = await fetchOrderOrThrow(input.orderId);
  if (
    !canUserViewOrderByRole({
      role: caller.operationalRole,
      userId: caller.userId,
      order,
    })
  ) {
    throw new Error("Esta entrega não está atribuída ao seu perfil.");
  }

  const currentStage = resolveOrderStage(order.status, order.notes);
  const nowIso = new Date().toISOString();
  const { meta, visibleNote } = parseOrderMetaNote(order.notes);

  // Idempotent guard: double-clicks or network retries on an already delivered order return safely.
  if (order.status === "completed" && meta.deliveryConfirmation) {
    return { mode: "server", order };
  }
  if (currentStage !== "saiu_entrega" && !caller.isAdmin) {
    throw new Error("Apenas encomendas que saíram para entrega podem ser confirmadas.");
  }

  const cleanNotes = input.notes?.trim() ?? "";
  const nextExceptions = [...(meta.exceptions ?? [])];
  if (input.condition !== "completa") {
    nextExceptions.push({
      id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type:
        input.condition === "parcial"
          ? "entrega_parcial"
          : input.condition === "devolucao"
            ? "devolucao"
            : "atraso",
      at: nowIso,
      actorName: caller.username,
      actorRole: caller.operationalRole,
      reason: cleanNotes,
      stage: "concluido",
    });
  }

  const nextMeta: OrderMeta = {
    ...meta,
    stage: "concluido",
    deliveryConfirmation: {
      receivedBy: input.receivedBy.trim(),
      confirmedAt: new Date(input.confirmedAt).toISOString(),
      condition: input.condition,
      notes: cleanNotes || undefined,
      actorName: caller.username,
      actorRole: caller.operationalRole,
    },
    exceptions: nextExceptions,
    timeline: [
      ...(meta.timeline ?? []),
      {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        stage: "concluido",
        at: nowIso,
        actorName: caller.username,
        actorRole: caller.operationalRole,
        actionType: "entrega",
        note: `Recebido por ${input.receivedBy.trim()} · ${deliveryConditionLabel(input.condition)}${cleanNotes ? ` — ${cleanNotes}` : ""}`,
      },
    ],
  };

  const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
  const { data: updated, error } = await supabaseAdmin
    .from("orders")
    .update({ notes: encodedNotes, status: "completed", updated_at: nowIso })
    .eq("id", order.id)
    .eq("updated_at", order.updated_at)
    .select("*")
    .maybeSingle();
  if (error) {
    throw new Error(error.message || "Não foi possível confirmar a entrega.");
  }
  if (!updated) {
    const fresh = await fetchOrderOrThrow(order.id);
    if (fresh.status === "completed") {
      return { mode: "server", order: fresh };
    }
    throw new Error("A encomenda foi actualizada por outro utilizador. Actualize e tente novamente.");
  }
  return { mode: "server", order: updated };
}

export async function recordOrderExceptionOnServer(
  userId: string,
  input: { orderId: string; type: OrderExceptionType; reason: string },
): Promise<ServerActionMode<{ order: Tables<"orders"> }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  if (caller.operationalRole === "vendedor") {
    throw new Error("O perfil Vendedor não pode registar exceções operacionais.");
  }
  if (input.type === "rejeicao" && !caller.isAdmin) {
    throw new Error("Apenas o Administrador pode registar rejeições da direção.");
  }

  const order = await fetchOrderOrThrow(input.orderId);
  if (
    !canUserViewOrderByRole({
      role: caller.operationalRole,
      userId: caller.userId,
      order,
    })
  ) {
    throw new Error("Sem permissão para registar ocorrências nesta encomenda.");
  }

  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new Error("Descreva o motivo da exceção.");
  }

  const nowIso = new Date().toISOString();
  const { meta, visibleNote } = parseOrderMetaNote(order.notes);
  const currentStage = resolveOrderStage(order.status, order.notes);
  const nextMeta: OrderMeta = {
    ...meta,
    exceptions: [
      ...(meta.exceptions ?? []),
      {
        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: input.type,
        at: nowIso,
        actorName: caller.username,
        actorRole: caller.operationalRole,
        reason: cleanReason,
        stage: currentStage,
      },
    ],
    timeline: [
      ...(meta.timeline ?? []),
      {
        id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        stage: currentStage,
        at: nowIso,
        actorName: caller.username,
        actorRole: caller.operationalRole,
        actionType: "excecao",
        note: `${exceptionTypeLabel(input.type)}: ${cleanReason}`,
      },
    ],
  };

  const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
  const { data: updated, error } = await supabaseAdmin
    .from("orders")
    .update({ notes: encodedNotes, updated_at: nowIso })
    .eq("id", order.id)
    .select("*")
    .single();
  if (error || !updated) {
    throw new Error(error?.message ?? "Não foi possível registar a exceção.");
  }
  return { mode: "server", order: updated };
}

export async function updateExpectedDeliveryOnServer(
  userId: string,
  input: { orderId: string; date: string },
): Promise<ServerActionMode<{ order: Tables<"orders"> }>> {
  if (!hasServerCredentials()) {
    return { mode: "client" };
  }
  const caller = await resolveUserOperationalRoleOnServer(userId);
  const order = await fetchOrderOrThrow(input.orderId);
  const currentStage = resolveOrderStage(order.status, order.notes);

  if (
    !caller.isAdmin &&
    (caller.operationalRole !== "vendedor" ||
      order.created_by !== caller.userId ||
      !canRoleEditOrderContent(caller.operationalRole, currentStage))
  ) {
    throw new Error(
      "Sem permissão para alterar a data prevista de entrega nesta etapa.",
    );
  }

  const cleanDate = input.date.trim();
  if (cleanDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error("Data prevista de entrega inválida.");
  }

  const nowIso = new Date().toISOString();
  const { meta, visibleNote } = parseOrderMetaNote(order.notes);
  const nextMeta: OrderMeta = {
    ...meta,
    expectedDeliveryDate: cleanDate || undefined,
  };
  const encodedNotes = encodeOrderMetaNote(nextMeta, visibleNote);
  const { data: updated, error } = await supabaseAdmin
    .from("orders")
    .update({ notes: encodedNotes, updated_at: nowIso })
    .eq("id", order.id)
    .select("*")
    .single();
  if (error || !updated) {
    throw new Error(error?.message ?? "Não foi possível guardar a data prevista.");
  }
  return { mode: "server", order: updated };
}
